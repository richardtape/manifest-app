# WHAT PI WORKS IN: one container a piece of work, driven over pi's RPC mode. Built by scripts/pi-image.sh.
# The model proxy runs from this same image, in a container of its own, as the user `node`.
# The platform's closed rooms run it too, where the root is read-only, /home/agent and /tmp are memory, and
# the model, npm's mirror and the database are at other addresses: /job/room.json has them (room.env.mjs).
#
# The base by its digest, since a tag moves. Alpine's own packages have no version here: they are what the
# base image's release of Alpine has on the day of the build, so building again may bring newer ones. So may
# npm: the two packages below are exact, but pi 1.10.0 comes with no lockfile, and most of what its own
# dependencies ask for is a range. The image, once built, is what does not change.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f

# fd and ripgrep: pi's `find` and `grep` use them, and would otherwise try to fetch them. nftables: for
# closed-network, which another container of this image runs. tar: the platform puts files in a room with it.
# chromium-swiftshader: without it a page that draws with WebGL is blank here, and pi cannot see what it makes.
RUN apk add --no-cache bash git ripgrep fd curl jq openssl tar chromium chromium-swiftshader font-noto nftables

# From npm itself, with a cache that is thrown away: the platform's mirror keeps what apps are built from.
RUN npm install -g @earendil-works/pi-coding-agent@1.10.0 playwright-core@1.61.1 \
      --ignore-scripts --registry=https://registry.npmjs.org/ --cache=/tmp/npm-cache \
 && rm -rf /tmp/npm-cache /root/.npm

# `node` is 1000 in the base. pi is somebody else, so that nothing of the proxy's is ever pi's: 1001, as the
# platform starts a room. A new volume at /workspace or /sessions takes its owner from the folder here.
RUN addgroup -g 1001 agent && adduser -u 1001 -G agent -D -h /home/agent -s /bin/bash agent \
 && mkdir -p /workspace /sessions /job /home/agent/.pi \
 && chown -R agent:agent /workspace /sessions /home/agent

# Root's, so pi can read the kit and never change it.
COPY proxy.mjs proxy-answer.mjs proxy-models.mjs proxy-request.mjs /opt/manifest-pi/
COPY app.mjs signed-in.mjs dev.env run-app sign-in-as /opt/manifest-pi/
COPY room.env.mjs in-room start-room /opt/manifest-pi/
COPY files.mjs fresh.mjs history.mjs merge.mjs mirror.mjs ended.mjs closed-network /opt/manifest-pi/
# pi's own folder as each piece of work begins with it: copied to ~/.pi/agent, since pi writes there. The
# guides are not here: they are put in ~/.pi/agent/skills/<name>/ as the work starts, a piece's SKILL.md and
# GUIDE.md beside each other. Our prompt is added to pi's own, which says how its tools are used.
# Each by its name, here as above, and never a folder: what else stands in one is not the kit's (kit-hash.mjs).
COPY agent/models.json agent/settings.json /opt/manifest-pi/agent/
COPY agent/extensions/ask.ts agent/extensions/bash.ts agent/extensions/guard.ts agent/extensions/say.ts \
     /opt/manifest-pi/agent/extensions/
COPY agent/lib/asks.ts agent/lib/guarding.ts agent/lib/progress.ts /opt/manifest-pi/agent/lib/
COPY SYSTEM.md /opt/manifest-pi/agent/APPEND_SYSTEM.md

# What the app under trial needs to start, and nobody needs to keep: made here, so never in our repository.
# The certificate is of a sign-in service that is not there, and its key is not kept.
# `none` is a repository with nothing in it, by which git reads the app's .gitignore and nothing of pi's.
RUN chmod 755 /opt/manifest-pi/run-app /opt/manifest-pi/sign-in-as /opt/manifest-pi/closed-network \
      /opt/manifest-pi/in-room /opt/manifest-pi/start-room \
 && git init -q --template= /opt/manifest-pi/none \
 && ln -s /opt/manifest-pi/run-app /opt/manifest-pi/sign-in-as /usr/local/bin/ \
 && mkdir /opt/manifest-pi/made && cd /opt/manifest-pi/made \
 && openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out app.key \
 && openssl req -x509 -quiet -newkey rsa:2048 -nodes -days 3650 -subj /CN=sign-in.invalid \
      -keyout /tmp/unused.key -out sign-in.crt \
 && rm /tmp/unused.key \
 && echo "SESSION_SECRET=$(openssl rand -hex 32)" > session.env \
 && chmod 644 app.key sign-in.crt session.env

# pi installs as a build of the platform does: running no package's install script, and from its mirror. Where
# that is, whoever starts a program says: containers.ts for our own containers, in-room in a room.
ENV NPM_CONFIG_IGNORE_SCRIPTS=true NPM_CONFIG_SAVE_EXACT=true \
    NPM_CONFIG_CACHE=/home/agent/.npm-cache \
    NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false
ENV PI_OFFLINE=1 PI_SKIP_VERSION_CHECK=1 PI_CODING_AGENT_DIR=/home/agent/.pi/agent
# So a script of pi's in /tmp finds playwright-core, and the browser it drives.
ENV NODE_PATH=/usr/local/lib/node_modules CHROMIUM=/usr/bin/chromium

USER agent
WORKDIR /workspace
# No VOLUME: whoever makes a container says which there are, and whose.
CMD ["/opt/manifest-pi/start-room"]
