#!/bin/bash
# F5b'S ACCEPTANCE AGAINST THE MOCK (the plan's Task 8, Step 1): what F5b asks of OUR server, driven
# through our API as the browser drives it, against manifest-mock at its `drafted` stage with mock
# mode's walk-through model. Every launch action (both drafts, the sends to the Manifest team, the
# sign-off request) is the person's own session, in the browser: the page's tests hold those
# (assessment.test.tsx, registration.test.tsx, sign-off.test.tsx), and this script asserts our
# server sends none of them. Our server's part of F5b is Privacy answers (Task 5: suggestions on the
# person's agent session, kept with what they type) and [Take it out]'s change (Task 7).
#
# It starts nothing. With the mock at `drafted` and writing its request log, and our server on a
# dev database our agent has never answered for (fresh, or just after check-keeping.sh's DELETE):
#
#   MANIFEST_MOCK_RECORDS=drafted MANIFEST_APP_MOCK_REQUESTS=<file> pnpm mock
#   pnpm dev:mock
#   REQUESTS=<file> bash scripts/check-clocks.sh
#
# AFTER THE OTHER SEVEN: it hands over a Keeping watch token (as the Overview does), which
# check-keeping.sh wants to be the first to do, so run it after check-keeping.sh, then restart the
# mock in its default stage. Its own change is stopped at its end, so the app is free again.
#
# The mock keeps nothing (FE-27), so what OUR server SENT the platform is read from the mock's own
# request log (scripts/mock.ts: each request's path, and whether a delegated token or the person's
# session carried it, never the credential) and from our store. One person only (FE-26), so a
# stranger's 404 is api/assessment.test.ts's, not this script's.
#
#   REQUESTS=<file>  the mock's request log (required). A negative control points it at a copy
#                    holding a launch action sent with a token.
#   SCAN=<file>      the database the no-credential scan reads (default: ours). A negative control
#                    points it at a copy holding a leaked row.
#
# bash 3.2 and the BSD userland (macOS): no associative arrays, no GNU flags. Needs jq, node, and
# curl 7.68 or later (two requests at the same moment: --parallel-immediate).
set -u

APP=${APP:-http://127.0.0.1:7105}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DB=${DB:-$ROOT/packages/server/.data/app.sqlite}
SCAN=${SCAN:-$DB}
REQUESTS=${REQUESTS:-}
EVIL=https://evil.staging.manifest.internal
# What mock mode's Privacy answers says for the first gap, and nothing for the rest (model/walkthrough.ts).
SAID='Each student’s name and the responses they post.'
# [Take it out]'s change, in the page's words (words.ts: takeOutWords, the attribute's own words).
DETAIL=givenName
TAKE_OUT='Stop asking UBC for their first name: nothing in the app uses it.'
# A launch action, or any read of the launch records: never our server's (Decision 8, D8).
LAUNCHING='/launch-records|/approval-request$|/rehearsal$|/approval$'

WORK=$(mktemp -d "${TMPDIR:-/tmp}/check-clocks.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
JAR="$WORK/jar"
BODY="$WORK/body"
FRAMES="$WORK/frames"
: > "$JAR"
: > "$FRAMES"

# THE SESSION'S NAME ON $APP's ORIGIN (FE-28): `__Host-` on https, the plain name on loopback http.
case "$APP" in
  https://*) SESSION_NAME=__Host-manifest_session ;;
  *) SESSION_NAME=manifest_session ;;
esac
jar_holds() {
  awk -F'\t' -v n="$1" -v v="${2:-}" '$6 == n && $7 != "" && (v == "" || $7 == v) { found = 1 } END { exit !found }' "$JAR"
}

passed=0
failed=0
STATUS=''

# call METHOD PATH [JSON]: our cookie, our Origin on a change.
call() {
  local method=$1 path=$2 json=${3:-}
  local args=(-sk -m 30 -o "$BODY" -w '%{http_code}' -c "$JAR" -b "$JAR" -X "$method")
  if [ "$method" != GET ]; then args+=(-H "origin: $APP" -H "idempotency-key: $(uuidgen)"); fi
  if [ -n "$json" ]; then args+=(-H 'content-type: application/json' --data "$json"); fi
  STATUS=$(curl "${args[@]}" "$APP$path") || STATUS=000
}

# evil METHOD PATH JSON: a student app's request, with our cookie and ITS Origin, and no other.
evil() {
  STATUS=$(curl -sk -m 30 -o "$BODY" -w '%{http_code}' -b "$JAR" -X "$1" \
    -H "origin: $EVIL" -H 'content-type: application/json' --data "$3" "$APP$2") || STATUS=000
}

body() { tr -d '\n' < "$BODY" | cut -c1-240; }

ok() { passed=$((passed + 1)); echo "ok   $1  $2"; }
no() { failed=$((failed + 1)); echo "FAIL $1  $2: $3"; }

# The conversation's whole state: the first frame of its stream, as the page reads it. Every frame
# read is kept, so the no-credential check reads what reached the page too.
frame() {
  curl -sN -m 3 -b "$JAR" "$APP/api/conversations/$1/events" 2> /dev/null |
    sed -n 's/^data: //p' | head -n 1 | tee -a "$FRAMES"
}

# until_state ID JQ [SECONDS]: wait for the state frame to satisfy JQ; leave it in $BODY.
until_state() {
  local id=$1 expr=$2 limit=${3:-30} waited=0
  while [ "$waited" -lt "$limit" ]; do
    frame "$id" > "$BODY"
    if jq -e "$expr" "$BODY" > /dev/null 2>&1; then return 0; fi
    sleep 1
    waited=$((waited + 1))
  done
  return 1
}

# sql QUERY: rows as JSON, read behind the store's back (as db.test.ts's dump does).
sql() {
  node -e "
    const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(process.argv[1], { readOnly: true })
    console.log(JSON.stringify(db.prepare(process.argv[2]).all()))
  " "$DB" "$1" 2> /dev/null
}

# A conversation's asked message, parsed; and every trace entry of its runs.
asked_of() { sql "select body from messages where conversation_id = '$1' order by seq" | jq -c '[.[] | .body | fromjson | select(.kind == "asked")][0] // {}'; }
trace_of() { sql "select t.entry from trace t join runs r on r.id = t.run_id where r.conversation_id = '$1' order by t.seq" | jq -c '[.[] | .entry | fromjson]'; }

# The mock's requests since this run began (line FROM on), as one JSON array.
since() { tail -n "+$((FROM + 1))" "$REQUESTS" | jq -sc '.'; }
# sessions: the agent sessions our server started on the app since this run began.
sessions() { since | jq --arg p "/v1/projects/$PROJECT/agent-sessions" '[.[] | select(.by == "token" and .method == "POST" and .path == $p)] | length'; }

# The gaps' answers kept for a draft, as the store holds them.
kept_for() { sql "select key, suggested, answer, edited_by, suggested_at from assessment_answers where project_id = '$PROJECT' and generated_at = '$1' order by position"; }

# mint JSON: a token in the person's session, as the page's button mints it. Leaves SECRET and TOKEN_ID.
mint() {
  call POST "/v1/projects/$PROJECT/tokens" "$1"
  SECRET=$(jq -r '.secret // empty' "$BODY")
  TOKEN_ID=$(jq -r '.token.id // empty' "$BODY")
}
SUGGESTING_TOKEN='{"name":"Privacy answers","capabilities":["project:read","agent:session"],"expiresInDays":1}'
# suggest_body VIEW: what the page sends our agent for a draft, with a token it just minted.
suggest_body() { jq -nc --arg t "$SECRET" --arg id "$TOKEN_ID" --argjson d "$1" '{token: $t, tokenId: $id, draft: $d}'; }

echo "F5b acceptance, mock mode, against $APP"

if [ -z "$REQUESTS" ] || [ ! -f "$REQUESTS" ]; then
  echo "No request log: start the mock with MANIFEST_APP_MOCK_REQUESTS=<file>, and name it here as REQUESTS=<file>." >&2
  exit 2
fi
FROM=$(wc -l < "$REQUESTS" | tr -d ' ')

call GET /
if [ "$STATUS" = 000 ]; then
  echo "Nothing answers on $APP. Start it: pnpm mock, then pnpm dev:mock" >&2
  exit 2
fi
if [ ! -f "$DB" ]; then
  echo "No database at $DB: is pnpm dev:mock running from this repository?" >&2
  exit 2
fi

call GET '/auth/login?returnTo=/'
if [ "$STATUS" = 302 ] && jar_holds "$SESSION_NAME"; then
  ok 0 "signed in through the mock's CWL"
else
  no 0 "signing in" "wanted 302 and a session, got $STATUS"
  echo "$passed passed, $failed failed"
  exit 1
fi
if [ "$(since | jq length)" = 0 ]; then
  echo "The mock wrote nothing to $REQUESTS as we signed in: is it the log this mock was started with?" >&2
  exit 2
fi

call GET /api/me
ME=$(jq -r '.id // empty' "$BODY")
call GET /v1/projects
PROJECT=$(jq -r '(if type == "array" then . else .projects end)[0].id // empty' "$BODY")
if [ -z "$PROJECT" ] || [ -z "$ME" ]; then
  echo "The mock listed no project, or named nobody: $(body)" >&2
  exit 2
fi

# The draft, as the page reads it in the person's session, and the view of it the page hands our agent
# (assessment.tsx's draftViewOf: each section's id and title, its facts' sentences, its gaps by id).
call GET "/v1/projects/$PROJECT/launch-records"
if ! jq -e '.privacyAssessment.state == "draft" and .privacyAssessment.draft != null' "$BODY" > /dev/null 2>&1; then
  echo "The mock's assessment is not a draft: start it with MANIFEST_MOCK_RECORDS=drafted. $(body)" >&2
  exit 2
fi
VIEW=$(jq -c '.privacyAssessment.draft | {generatedAt, sections: [.sections[] | {id, title, facts: [.facts[].value], gaps: [.gaps[] | {key: .id, ask: .text}]}]}' "$BODY")
DRAFTED=$(printf '%s' "$VIEW" | jq -r .generatedAt)
KEYS=$(printf '%s' "$VIEW" | jq -c '[.sections[].gaps[].key]')
if [ "$(sql "select count(*) as n from assessment_answers where project_id = '$PROJECT'" | jq -r '.[0].n')" != 0 ]; then
  echo "Our agent has answered for this app already: start from a fresh dev database, or just after check-keeping.sh." >&2
  exit 2
fi

# The Keeping watch, as the Overview hands it over (F6): the answers are read and edited by the
# app's kept members alone (Decision 10).
call POST "/v1/projects/$PROJECT/tokens" '{"name":"Keeping watch","capabilities":["project:read","output:read"],"expiresInDays":365}'
WATCH=$(jq -c '{token: .secret, tokenId: .token.id, expiresAt: .token.expiresAt}' "$BODY")
call POST "/api/apps/$PROJECT/keeping" "$WATCH"
if [ "$STATUS" != 201 ] && [ "$STATUS" != 200 ]; then
  echo "Our server would not keep the app's watch: $STATUS $(body)" >&2
  exit 2
fi

# 1 and 2. [Start]'s suggestions, asked twice at the same moment (the page's mint, then the same
# draft again, as a second tab would): one answers what our agent suggested, an answer per gap in
# the draft's order (mock mode's sentence for the first, nothing for the rest), kept; the other is
# 409 SUGGESTING. After: what is kept is answered, and asking again starts no second session.
mint "$SUGGESTING_TOKEN"
suggest_body "$VIEW" > "$WORK/suggest.json"
curl -sk -m 30 -Z --parallel-immediate -b "$JAR" -H "origin: $APP" -H 'content-type: application/json' \
  --data @"$WORK/suggest.json" -w '%{filename_effective} %{http_code}\n' \
  -o "$WORK/one" "$APP/api/apps/$PROJECT/assessment/suggestions" \
  -o "$WORK/two" "$APP/api/apps/$PROJECT/assessment/suggestions" > "$WORK/codes" 2> /dev/null
ONE=$(awk -v f="$WORK/one" '$1 == f { print $2 }' "$WORK/codes")
TWO=$(awk -v f="$WORK/two" '$1 == f { print $2 }' "$WORK/codes")
if [ "$ONE" = 200 ]; then WON="$WORK/one" LOST="$WORK/two" LOST_STATUS=$TWO; else WON="$WORK/two" LOST="$WORK/one" LOST_STATUS=$ONE; fi
ANSWERS=$(jq -c '.answers // null' "$WON")
KEPT=$(kept_for "$DRAFTED")
if printf '%s' "$ANSWERS" | jq -e --argjson k "$KEYS" --arg s "$SAID" '
    (map(.key) == $k) and .[0].suggested == $s and all(.[1:][]; .suggested == null) and all(.[]; .answer == null)' > /dev/null &&
  printf '%s' "$KEPT" | jq -e --argjson k "$KEYS" --arg s "$SAID" '(map(.key) == $k) and .[0].suggested == $s and all(.[]; .suggested_at != null)' > /dev/null; then
  ok 1 "[Start]'s suggestions → 200, $(printf '%s' "$KEYS" | jq length) gaps in the draft's order, the first \"$SAID\", the rest none; kept, each with when it was suggested"
else
  no 1 "[Start]'s suggestions" "answered $ONE and $TWO: $(printf '%s' "$ANSWERS" | jq -c '[.[]? | {key, suggested}]' | cut -c1-300); kept $(printf '%s' "$KEPT" | jq -c '[.[]? | {key, suggested}]' | cut -c1-200)"
fi

STARTED=$(sessions)
call GET "/api/apps/$PROJECT/assessment?draft=$DRAFTED"
READ="$STATUS $(jq -c --argjson a "$ANSWERS" '{suggesting, suggested, same: (.answers == $a)}' "$BODY")"
mint "$SUGGESTING_TOKEN"
call POST "/api/apps/$PROJECT/assessment/suggestions" "$(suggest_body "$VIEW")"
AGAIN="$STATUS $(jq -c --argjson a "$ANSWERS" '{same: (.answers == $a)}' "$BODY")"
AFTER=$(sessions)
KEPT_AGAIN=$(kept_for "$DRAFTED")
if [ "$LOST_STATUS $(tr -d '\n' < "$LOST")" = '409 {"error":{"code":"SUGGESTING"}}' ] &&
  [ "$READ" = '200 {"suggesting":false,"suggested":true,"same":true}' ] && [ "$AGAIN" = '200 {"same":true}' ] &&
  [ "$STARTED" = 1 ] && [ "$AFTER" = 1 ] && [ "$KEPT_AGAIN" = "$KEPT" ]; then
  ok 2 "the same draft at the same moment → 409 SUGGESTING; after: GET …/assessment → $READ; asked again → $AGAIN; $AFTER agent session started in all, nothing kept moved"
else
  no 2 "one suggestion per draft" "the other → $LOST_STATUS $(tr -d '\n' < "$LOST" | cut -c1-120); GET → $READ; again → $AGAIN; sessions $STARTED then $AFTER; kept moved: $([ "$KEPT_AGAIN" = "$KEPT" ] && echo no || echo yes)"
fi

# 3. What they type, kept as typed (Decision 11), and carried to a new draft whose gap asks the
#    same words (Decision 9); a gap whose words changed takes the new suggestion, never the old answer.
FIRST_KEY=$(printf '%s' "$KEYS" | jq -r '.[0]')
SECOND_KEY=$(printf '%s' "$KEYS" | jq -r '.[1]')
TYPED='Their name and what they post. Nothing else.'
TYPED_TOO='Not decided yet.'
call PUT "/api/apps/$PROJECT/assessment/answers" "$(jq -nc --arg d "$DRAFTED" --arg k "$FIRST_KEY" --arg a "$TYPED" '{draft: $d, key: $k, answer: $a}')"
EDITED=$STATUS
call PUT "/api/apps/$PROJECT/assessment/answers" "$(jq -nc --arg d "$DRAFTED" --arg k "$SECOND_KEY" --arg a "$TYPED_TOO" '{draft: $d, key: $k, answer: $a}')"
EDITED="$EDITED $STATUS"
call GET "/api/apps/$PROJECT/assessment?draft=$DRAFTED"
READ_BACK=$(jq -c --arg k "$FIRST_KEY" --arg j "$SECOND_KEY" '[.answers[] | select(.key == $k or .key == $j) | {answer, editedBy}]' "$BODY")
DRAFTED_AGAIN=$(printf '%s' "$VIEW" | jq -r '.generatedAt | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601 + 86400 | todate')
NEW_VIEW=$(printf '%s' "$VIEW" | jq -c --arg g "$DRAFTED_AGAIN" --arg j "$SECOND_KEY" \
  '.generatedAt = $g | .sections |= map(.gaps |= map(if .key == $j then .ask += " Say it again, now it has changed." else . end))')
mint "$SUGGESTING_TOKEN"
call POST "/api/apps/$PROJECT/assessment/suggestions" "$(suggest_body "$NEW_VIEW")"
CARRIED="$STATUS $(jq -c --arg k "$FIRST_KEY" --arg j "$SECOND_KEY" '[.answers[]? | select(.key == $k or .key == $j) | {answer, editedBy}]' "$BODY")"
WANTED_BACK=$(jq -nc --arg a "$TYPED" --arg b "$TYPED_TOO" --arg m "$ME" '[{answer: $a, editedBy: $m}, {answer: $b, editedBy: $m}]')
WANTED_CARRIED=$(jq -nc --arg a "$TYPED" --arg m "$ME" '[{answer: $a, editedBy: $m}, {answer: null, editedBy: null}]')
if [ "$EDITED" = '204 204' ] && [ "$READ_BACK" = "$WANTED_BACK" ] && [ "$CARRIED" = "200 $WANTED_CARRIED" ]; then
  ok 3 "two answers typed → $EDITED, kept as typed, by them; a draft of $DRAFTED_AGAIN → the same words' answer carried, the changed gap's not"
else
  no 3 "kept as typed, carried by the same words" "typed → $EDITED; read back $READ_BACK; the new draft → $CARRIED"
fi

# 4. Refusals, each keeping nothing: another Origin; a draft over its bounds; an answer over the
#    platform's 2,000 (never cut); a token that is not this app's, with no session started for it.
#    The mock refuses a project it does not hold (404), as the platform refuses a token another
#    app's: so this is the platform's refusal said in ours. A token that reads ANOTHER project than
#    the one asked is api/assessment.test.ts's (the mock holds one).
REFUSED=''
evil POST "/api/apps/$PROJECT/assessment/suggestions" "$(suggest_body "$VIEW")"
REFUSED="$REFUSED suggest:$STATUS:$(jq -r '.error.code // empty' "$BODY")"
evil PUT "/api/apps/$PROJECT/assessment/answers" "$(jq -nc --arg d "$DRAFTED" --arg k "$FIRST_KEY" '{draft: $d, key: $k, answer: "From a student app."}')"
REFUSED="$REFUSED answer:$STATUS:$(jq -r '.error.code // empty' "$BODY")"
BOUNDS_AT=2000-01-01T00:00:00.000Z
SEVEN=$(printf '%s' "$VIEW" | jq -c --arg g "$BOUNDS_AT" '.generatedAt = $g | .sections = ([range(7)] | map({id: "data", title: "Too many", facts: [], gaps: []}))')
call POST "/api/apps/$PROJECT/assessment/suggestions" "$(suggest_body "$SEVEN")"
REFUSED="$REFUSED seven-sections:$STATUS:$(jq -r '.error.code // empty' "$BODY")"
LONG=$(printf '%s' "$VIEW" | jq -c --arg g "$BOUNDS_AT" '.generatedAt = $g | .sections[0].gaps[0].ask = ("x" * 1001)')
call POST "/api/apps/$PROJECT/assessment/suggestions" "$(suggest_body "$LONG")"
REFUSED="$REFUSED long-gap:$STATUS:$(jq -r '.error.code // empty' "$BODY")"
call PUT "/api/apps/$PROJECT/assessment/answers" "$(jq -nc --arg d "$DRAFTED" --arg k "$FIRST_KEY" '{draft: $d, key: $k, answer: ("y" * 2001)}')"
REFUSED="$REFUSED long-answer:$STATUS:$(jq -r '.error.code // empty' "$BODY")"
OTHER=$(uuidgen | tr 'A-Z' 'a-z')
BEFORE_OTHER=$(since | jq length)
call POST "/api/apps/$OTHER/assessment/suggestions" "$(suggest_body "$VIEW")"
REFUSED="$REFUSED another-app:$STATUS:$(jq -r '.error.code // empty' "$BODY")"
OTHER_SESSIONS=$(tail -n "+$((FROM + BEFORE_OTHER + 1))" "$REQUESTS" | jq -sc '[.[] | select(.path | test("/agent-sessions"))] | length')
NOTHING=$(sql "select (select count(*) from assessment_answers where project_id = '$OTHER' or generated_at = '$BOUNDS_AT') + (select count(*) from minted where project_id = '$OTHER') as n" | jq -r '.[0].n')
STILL=$(kept_for "$DRAFTED" | jq -r --arg k "$FIRST_KEY" '.[] | select(.key == $k) | .answer')
WANTED_REFUSED=' suggest:403:ORIGIN_REFUSED answer:403:ORIGIN_REFUSED seven-sections:400:REQUEST_INVALID long-gap:400:REQUEST_INVALID long-answer:400:ANSWER_INVALID another-app:400:TOKEN_NOT_FOR_PROJECT'
if [ "$REFUSED" = "$WANTED_REFUSED" ] && [ "$NOTHING" = 0 ] && [ "$OTHER_SESSIONS" = 0 ] && [ "$STILL" = "$TYPED" ]; then
  ok 4 "refused:$REFUSED; nothing kept for them, no session started, the typed answer still as typed"
else
  no 4 "refusals keep nothing" "refused:$REFUSED; rows kept $NOTHING, sessions $OTHER_SESSIONS, the typed answer now \"$(printf '%s' "$STILL" | cut -c1-40)\""
fi

# 5. [Take it out] (Task 7, Decision 13): a change of the page's words carrying the attribute, kept
#    on the conversation and found again by its route, so a second press opens it; stopped, it is
#    set aside and no longer under way (the route answers 404), and the app is free again.
call GET "/api/apps/$PROJECT/attributes/$DETAIL/conversation"
NONE_YET=$STATUS
mint "$(jq -nc --arg n "Changing — $TAKE_OUT" '{name: ($n | .[0:64]), capabilities: ["project:read","source:write","secret:write","build:create","release:create","release:deploy","output:read","agent:session","agent:room"], expiresInDays: 7}')"
call POST "/api/apps/$PROJECT/conversations" "$(jq -nc --arg w "$TAKE_OUT" --arg t "$SECRET" --arg id "$TOKEN_ID" --arg d "$DETAIL" '{words: $w, token: $t, tokenId: $id, attribute: {name: $d}}')"
STARTED_CHANGE=$STATUS
CHANGE=$(jq -r '.id // empty' "$BODY")
call GET "/api/apps/$PROJECT/attributes/$DETAIL/conversation"
FOUND="$STATUS $(jq -r '.id // empty' "$BODY")"
TAKEN=$(asked_of "$CHANGE" | jq -c '{words, attribute}')
# Planned (the app free), or waiting behind another's work: either way under way, and stoppable.
if until_state "$CHANGE" '.conversation.state | IN("plan-ready", "waiting")' 30; then
  SETTLED=$(jq -r .conversation.state "$BODY")
else
  SETTLED="unsettled: $(jq -c '{state: .conversation.state}' "$BODY")"
fi
call POST "/api/conversations/$CHANGE/stop" '{}'
STOPPED=$STATUS
call GET "/api/apps/$PROJECT/attributes/$DETAIL/conversation"
GONE=$STATUS
call GET "/api/apps/$PROJECT/conversations"
HELD=$(jq -c '[.[] | select(.state | IN("making","planning","plan-ready","choosing","agreed","paused","waiting"))] | length' "$BODY")
if [ "$NONE_YET" = 404 ] && [ "$STARTED_CHANGE" = 201 ] && [ "$FOUND" = "200 $CHANGE" ] &&
  [ "$TAKEN" = "$(jq -nc --arg w "$TAKE_OUT" --arg d "$DETAIL" '{words: $w, attribute: {name: $d}}')" ] &&
  { [ "$SETTLED" = plan-ready ] || [ "$SETTLED" = waiting ]; }; then
  if [ "$STOPPED" = 202 ] && [ "$GONE" = 404 ] && [ "$HELD" = 0 ]; then
    ok 5 "[Take it out] for $DETAIL → 201, kept as $TAKEN, found again by its route ($FOUND), $SETTLED; stopped → $STOPPED, then not under way ($GONE), the app free"
  else
    no 5 "[Take it out]'s change stopped" "stop → $STOPPED; found again → $GONE; conversations holding the app: $HELD"
  fi
else
  no 5 "[Take it out]'s change" "before → $NONE_YET; started → $STARTED_CHANGE $CHANGE; found again → $FOUND; kept as $TAKEN; $SETTLED"
fi

# 6. Our server sent none of the launch actions, and read no launch record: in the mock's request log,
#    nothing on those paths carried a delegated token (our server's), while the page's own reads of
#    them, in the person's session, are there (so the log sees those paths); and the change's trace
#    names none.
LOG=$(since)
OURS=$(printf '%s' "$LOG" | jq -c --arg l "$LAUNCHING" '[.[] | select(.by == "token" and (.path | test($l))) | "\(.method) \(.path)"]')
THEIRS=$(printf '%s' "$LOG" | jq --arg l "$LAUNCHING" '[.[] | select(.by == "session" and (.path | test($l)))] | length')
TOKEN_CALLS=$(printf '%s' "$LOG" | jq -c '[.[] | select(.by == "token") | "\(.method) \(.path | gsub("[0-9a-f]{8}-[0-9a-f-]{27}"; ":id"))"] | unique')
TRACED=$(trace_of "$CHANGE" | jq -c '[.[] | select(.kind == "platform" and (.operation | test("Rehearsal|Approval|approveRelease|rejectRelease|IamRegistration|PrivacyAssessment|LaunchRecords"))) | .operation]')
if [ "$OURS" = '[]' ] && [ "$THEIRS" -ge 1 ] && [ "$TRACED" = '[]' ]; then
  ok 6 "no launch action or launch record by our server's token in $(printf '%s' "$LOG" | jq length) requests (the page's own: $THEIRS); ours were $TOKEN_CALLS"
else
  no 6 "our server sent no launch action" "by token: $OURS; the page's own: $THEIRS; in the change's trace: $TRACED"
fi

# 7. No credential anywhere: not the mock's token, not a model key, in any table (assessment_answers
#    and minted among them), any frame the page was sent, or the mock's request log.
DUMP=$(node -e "
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(process.argv[1], { readOnly: true })
  const tables = db.prepare(\"select name from sqlite_master where type = 'table'\").all()
  console.log(tables.map(({ name }) => JSON.stringify(db.prepare('select * from \"' + name + '\"').all())).join('\n'))
" "$SCAN" 2> /dev/null)
CREDENTIAL='(^|[^A-Za-z0-9_])(mft_|sk-)'
LEAKED=$( (printf '%s\n' "$DUMP"; cat "$FRAMES"; printf '%s\n' "$LOG") | grep -Eo "$CREDENTIAL[A-Za-z0-9_-]{0,12}" | head -3 | tr '\n' ' ')
ROWS=$(sql "select count(*) as n from assessment_answers where project_id = '$PROJECT'" | jq -r '.[0].n')
if [ -n "$DUMP" ] && [ -z "$LEAKED" ] && [ "${ROWS:-0}" -gt 0 ]; then
  ok 7 "no mft_ and no sk- in any table ($(printf '%s' "$DUMP" | wc -c | tr -d ' ') bytes, $ROWS answers kept), frame ($(wc -l < "$FRAMES" | tr -d ' ') read) or request logged"
else
  no 7 "no credential kept" "credentials $LEAKED; answers kept ${ROWS:-0}"
fi

# 8. Our agent's words, as the person reads them: no machinery (C3, Decision 9's list), in every
#    suggestion kept for this app.
cat > "$WORK/words.mts" << EOF
import { machineryIn } from '$ROOT/packages/web/src/screens/machinery.ts'
let input = ''
process.stdin.on('data', (chunk) => (input += chunk))
process.stdin.on('end', () => {
  const said = (JSON.parse(input) as { suggested: string }[]).map((row) => row.suggested)
  console.log(JSON.stringify({ n: said.length, found: said.flatMap((one) => machineryIn(one)) }))
})
EOF
WORDS=$(sql "select suggested from assessment_answers where project_id = '$PROJECT' and suggested is not null" |
  (cd "$ROOT" && pnpm exec tsx "$WORK/words.mts" 2> /dev/null))
if printf '%s' "$WORDS" | jq -e '.n >= 1 and .found == []' > /dev/null 2>&1; then
  ok 8 "$(printf '%s' "$WORDS" | jq -r .n) suggestions kept, no machinery word in any"
else
  no 8 "no machinery in our agent's words" "${WORDS:-nothing read}"
fi

echo "$passed passed, $failed failed"
[ "$failed" = 0 ]
