#!/bin/bash
# F2'S ACCEPTANCE (the plan's Task 10, step 1): moments 3–5 driven through OUR API as the
# browser drives it, against manifest-mock with mock mode's walk-through model. It starts
# nothing: start `pnpm mock` and `pnpm dev:mock` first. It asserts BODIES, and every line says
# what it asked, what it wanted and what came back.
#
#   bash scripts/check-describing.sh
#
# What the browser does in the person's session (the intake session, the project, the token),
# it does here against the mock through our /v1 proxy, as the page does. The mock answers its
# own fixtures whatever is asked (M2, FE-27), so what OUR server sent is read from what the
# conversation recorded, never from the mock's answer (step 7).
#
# bash 3.2 and the BSD userland (macOS): no associative arrays, no GNU flags. Needs jq and node.
set -u

APP=${APP:-http://127.0.0.1:7105}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DB=${DB:-$ROOT/packages/server/.data/app.sqlite}
EVIL=https://evil.staging.manifest.internal
WORDS="A page where students post a response to the week's reading. They shouldn't see anyone else's until they've posted their own. I want to be able to skim them all the night before the seminar. About 200 students."

WORK=$(mktemp -d "${TMPDIR:-/tmp}/check-describing.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
JAR="$WORK/jar"
BODY="$WORK/body"
: > "$JAR"

# THE SESSION'S NAME ON $APP's ORIGIN (FE-28, contract 1.6.0's sessionCookieFor): `__Host-` on
# https, the plain name on loopback http (the mock). jar_holds NAME [VALUE]: the jar holds a
# cookie of EXACTLY that name (curl's sixth field), and that value when one is named. Never a
# substring: `__Host-manifest_session` contains `manifest_session`.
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

# call METHOD PATH [JSON] [extra curl args...]: our cookie, our Origin on a change.
call() {
  local method=$1 path=$2 json=${3:-}
  shift 3 2>/dev/null || shift $#
  local args=(-sk -m 20 -o "$BODY" -w '%{http_code}' -c "$JAR" -b "$JAR" -X "$method")
  if [ "$method" != GET ]; then
    args+=(-H "origin: $APP" -H "idempotency-key: $(uuidgen)")
  fi
  if [ -n "$json" ]; then args+=(-H 'content-type: application/json' --data "$json"); fi
  STATUS=$(curl "${args[@]}" "$@" "$APP$path") || STATUS=000
}

body() { tr -d '\n' < "$BODY" | cut -c1-200; }

# ok N WHAT, or no N WHAT WHY.
ok() { passed=$((passed + 1)); echo "ok   $1  $2"; }
no() { failed=$((failed + 1)); echo "FAIL $1  $2: $3"; }

# check N WHAT WANT-STATUS JQ: the status AND the body, by a jq expression that must be true.
check() {
  local n=$1 what=$2 want=$3 expr=$4
  if [ "$STATUS" = "$want" ] && jq -e "$expr" "$BODY" > /dev/null 2>&1; then
    ok "$n" "$what → $STATUS, $expr"
  else
    no "$n" "$what" "wanted $want and $expr, got $STATUS: $(body)"
  fi
}

# The conversation's whole state: the first frame of its stream, as the page reads it.
frame() {
  curl -sN -m 3 -b "$JAR" "$APP/api/conversations/$1/events" 2> /dev/null |
    sed -n 's/^data: //p' | head -n 1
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

echo "F2 acceptance, mock mode, against $APP"

call GET /
if [ "$STATUS" = 000 ]; then
  echo "Nothing answers on $APP. Start it: pnpm mock, then pnpm dev:mock" >&2
  exit 2
fi
if [ ! -f "$DB" ]; then
  echo "No database at $DB: is pnpm dev:mock running from this repository?" >&2
  exit 2
fi

# 0. Signed in: the mock fakes CWL.
call GET '/auth/login?returnTo=/'
if [ "$STATUS" = 302 ] && jar_holds "$SESSION_NAME"; then
  ok 0 "signed in through the mock's CWL"
else
  no 0 "signing in" "wanted 302 and a session, got $STATUS"
  echo "$passed passed, $failed failed"
  exit 1
fi

# 1. A conversation, in their words; then the intake key, from the person's session.
call POST /api/conversations "$(jq -n --arg d "$WORDS" '{description: $d}')"
check 1 "POST /api/conversations" 201 '.state == "describing" and (.description | test("About 200 students"))'
ID=$(jq -r .id "$BODY")
call POST /v1/intake-sessions ''
INTAKE=$(jq -r .session.id "$BODY")
jq '{key, baseUrl, model: .session.model, expiresAt: .session.expiresAt}' "$BODY" > "$WORK/key"
call POST "/api/conversations/$ID/intake-key" "$(cat "$WORK/key")"
if [ "$STATUS" = 204 ]; then ok 1b "the intake key handed over → 204"; else no 1b "the intake key" "wanted 204, got $STATUS: $(body)"; fi

# 2. Round 1: the walk-through's three questions.
call POST "/api/conversations/$ID/intake" '{}'
if until_state "$ID" '.conversation.state == "questions"' &&
  jq -e '.intake.round == 1 and (.intake.understood.questions | length) == 3' "$BODY" > /dev/null; then
  ok 2 "round 1 asked three questions: $(jq -c '[.intake.understood.questions[].id]' "$BODY")"
else
  no 2 "round 1" "$(body)"
fi

# 3. Round 2, because of an answer: one more; answered, there is nothing left to ask, and the list.
call POST "/api/conversations/$ID/intake" '{"round":1,"answers":{"q1":"No"}}'
if until_state "$ID" '.conversation.state == "questions" and .intake.round == 2' &&
  jq -e '(.intake.understood.questions | length) == 1 and .intake.answers == {"Can a student change a response after posting it?":"No"}' "$BODY" > /dev/null; then
  ok 3 "round 2 asked one more: $(jq -c '[.intake.understood.questions[].ask]' "$BODY")"
else
  no 3 "round 2" "$(body)"
fi
call POST "/api/conversations/$ID/intake" '{"round":2,"answers":{"q4":"Yes"}}'
if until_state "$ID" '.conversation.state == "stories"' &&
  jq -e '.intake.stories.version == 1 and (.intake.stories.list | length) == 6 and ([.intake.asked[] | select(.answer == null)] | length) == 2' "$BODY" > /dev/null; then
  ok 3b "the list, six lines, $(jq '[.intake.stories.list[] | select(.from == null)] | length' "$BODY") of them our guess"
else
  no 3b "the list" "$(body)"
fi

# 3c. One line changed, and agreed: their words exactly, and on to its name.
call POST "/api/conversations/$ID/stories" '{"version":1,"changed":{"S1":" Post one response a week, or two. "},"removed":[],"added":[]}'
if [ "$STATUS" = 202 ] && until_state "$ID" '.conversation.state == "naming"' &&
  jq -e '.intake.stories.agreed and .intake.stories.version == 2 and .intake.stories.list[0].text == "Post one response a week, or two."' "$BODY" > /dev/null; then
  ok 3c "a line changed and the list agreed: $(jq -c '.intake.stories.list[0].text' "$BODY")"
else
  no 3c "the list, changed and agreed" "wanted 202 and naming, got $STATUS: $(body)"
fi

# 4. Three names; the blueprint, from the list the browser read.
call POST "/api/conversations/$ID/names" '{"taken":[]}'
if until_state "$ID" '(.intake.names | length) == 3'; then
  ok 4 "three names: $(jq -c '[.intake.names[].slug]' "$BODY")"
else
  no 4 "names" "$(body)"
fi
call GET /v1/blueprints
call POST "/api/conversations/$ID/blueprint" "$(jq -c '{blueprints: .}' "$BODY")"
if until_state "$ID" '.intake.blueprint.blueprint == "node-ts-mongo@1"'; then
  ok 4b "the blueprint: node-ts-mongo@1"
else
  no 4b "the blueprint" "$(body)"
fi

# 5. Make it, in the person's session: the project, its token, the handover; the intake ended.
call POST /v1/projects '{"slug":"reading-responses","name":"Reading responses","blueprint":"node-ts-mongo@1","audience":{"scale":"class","burst":"synchronised"}}'
check 5 "createProject (the mock's own project: FE-27)" 201 '.id | test("^[0-9a-f-]{36}$")'
PROJECT=$(jq -r .id "$BODY")
call POST "/v1/projects/$PROJECT/tokens" '{"name":"Building — First build","capabilities":["project:read","source:write","secret:write","build:create","release:create","release:deploy","output:read","agent:session","agent:room"],"expiresInDays":7}'
check 5b "mintToken" 201 '.secret | startswith("mft_")'
TOKEN=$(jq -r .secret "$BODY")
call DELETE "/v1/intake-sessions/$INTAKE" ''
call POST "/api/conversations/$ID/project" "$(jq -n --arg p "$PROJECT" --arg t "$TOKEN" '{projectId: $p, token: $t}')"
if [ "$STATUS" = 204 ] && until_state "$ID" ".conversation.state == \"making\" and .intake.project.id == \"$PROJECT\""; then
  ok 5c "handed over → 204; making, tied to $PROJECT"
else
  no 5c "the handover" "wanted 204 and making, got $STATUS: $(body)"
fi

# 6. The plan, written; corrected, one row marked; agreed.
call POST "/api/conversations/$ID/plan" '{}'
if [ "$STATUS" = 202 ] && until_state "$ID" '.conversation.state == "plan-ready"' &&
  jq -e '.plan.version == 1 and .plan.plan.changed == [] and .plan.plan.onlyYouKnow == [] and (.plan.plan.stories | length) == 6' "$BODY" > /dev/null; then
  ok 6 "the plan, version 1: $(jq -c '.plan.plan | {studentsSee, whoGetsIn}' "$BODY" | cut -c1-120)…"
else
  no 6 "the plan" "wanted 202 and plan-ready, got $STATUS: $(body)"
fi
call POST "/api/conversations/$ID/plan/correction" '{"correction":"My TA should see everything too."}'
if [ "$STATUS" = 202 ] && until_state "$ID" '.conversation.state == "plan-ready" and .plan.version == 2' &&
  jq -e '.plan.plan.changed == ["youSee"] and .plan.plan.storyMarks == {"changed":["S3"],"removed":[]}' "$BODY" > /dev/null; then
  ok 6b "corrected: version 2, one row marked, youSee, and one line of the list, S3"
else
  no 6b "the correction" "wanted version 2 with youSee marked, got $STATUS: $(body)"
fi
# A window behind, still showing version 1, never agrees to version 2 (a deferred Minor).
call POST "/api/conversations/$ID/plan/agree" '{"version":1,"answers":{}}'
if [ "$STATUS" = 409 ] && jq -e '.error.code == "PLAN_CHANGED"' "$BODY" > /dev/null; then
  ok 6c "a window behind, agreeing to version 1: 409 PLAN_CHANGED"
else
  no 6c "a window behind" "wanted 409 PLAN_CHANGED, got $STATUS: $(body)"
fi
# F3 Decision 11: agreed, and round 1 starts at once on our server, so the state a poll sees
# next is the round's (building, or paused on a question, or built), never agreed for long.
call POST "/api/conversations/$ID/plan/agree" '{"version":2,"answers":{}}'
if [ "$STATUS" = 202 ] && until_state "$ID" '.round.round == 1 and (.conversation.state | IN("building", "paused", "built"))'; then
  ok 6d "agreed, to version 2, and round 1 started: $(jq -c '{state: .conversation.state, round: .round.status}' "$BODY")"
else
  no 6d "agreeing" "wanted 202 and round 1 started, got $STATUS: $(body)"
fi

# 7. What our server sent to createCommit, as the conversation records it: a dry run, then
#    the commit, each with docs/plan.md and the list they agreed, docs/stories.md, and nothing else.
sql "select body from messages where conversation_id = '$ID' order by seq" > "$BODY"
SENT=$(jq -c '[.[].body | fromjson | select(.kind == "agreed")][0].sent | map({dryRun, paths})' "$BODY")
if [ "$SENT" = '[{"dryRun":true,"paths":["docs/plan.md","docs/stories.md"]},{"dryRun":false,"paths":["docs/plan.md","docs/stories.md"]}]' ]; then
  ok 7 "createCommit: a dry run, then the commit, the plan and the list alone: $SENT"
else
  no 7 "what was sent to createCommit" "got $SENT"
fi

# 8. A student app's post: refused, and nothing changes.
call POST "/api/conversations/$ID/plan" '{}' -H "origin: $EVIL"
check 8 "POST from $EVIL" 403 '. == {"error":{"code":"ORIGIN_REFUSED"}}'

# 10. A refusal carries a reference, and problems holds its row. A conversation with no key
#     handed over: its intake is refused INTAKE_KEY_MISSING, on its stream.
call POST /api/conversations "$(jq -n --arg d "$WORDS" '{description: $d}')"
OTHER=$(jq -r .id "$BODY")
curl -sN -m 15 -b "$JAR" "$APP/api/conversations/$OTHER/events" > "$WORK/stream" 2> /dev/null &
STREAM=$!
sleep 1
call POST "/api/conversations/$OTHER/intake" '{}'
waited=0
until grep -q '"kind":"refusal"' "$WORK/stream" || [ "$waited" -ge 10 ]; do sleep 1; waited=$((waited + 1)); done
kill "$STREAM" 2> /dev/null
wait "$STREAM" 2> /dev/null
REFUSAL=$(sed -n 's/^data: //p' "$WORK/stream" | jq -c 'select(.kind == "refusal")' | head -n 1)
REFERENCE=$(printf '%s' "$REFUSAL" | jq -r .reference 2> /dev/null)
ROW=$(sql "select * from problems where reference = '$REFERENCE'")
if printf '%s' "$REFERENCE" | grep -Eq '^[0-9A-F]{4}-[0-9A-F]{4}$' &&
  printf '%s' "$ROW" | jq -e ".[0].code == \"INTAKE_KEY_MISSING\" and .[0].conversation_id == \"$OTHER\"" > /dev/null; then
  ok 10 "a refusal with its reference $REFERENCE, and its row: $(printf '%s' "$ROW" | jq -c '.[0] | {code, place, operation}')"
else
  no 10 "a refusal and its row" "frame $REFUSAL; row $ROW"
fi

# 9. No credential anywhere: not the mock's token, not a model key, in any table.
DUMP=$(node -e "
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(process.argv[1], { readOnly: true })
  const tables = db.prepare(\"select name from sqlite_master where type = 'table'\").all()
  console.log(tables.map(({ name }) => JSON.stringify(db.prepare('select * from \"' + name + '\"').all())).join('\n'))
" "$DB" 2> /dev/null)
# Where a key can begin, never inside a word: "risk-free" and "task-based" are words (the final review).
KEYS='(^|[^A-Za-z0-9_])(mft_|sk-)'
if [ -n "$DUMP" ] && ! printf '%s' "$DUMP" | grep -Eq "$KEYS"; then
  ok 9 "no mft_ and no sk- in any table ($(printf '%s' "$DUMP" | wc -c | tr -d ' ') bytes read)"
else
  no 9 "no credential kept" "found $(printf '%s' "$DUMP" | grep -Eo "$KEYS[A-Za-z0-9_-]{0,12}" | head -3 | tr '\n' ' ')"
fi

echo "$passed passed, $failed failed"
[ "$failed" = 0 ]
