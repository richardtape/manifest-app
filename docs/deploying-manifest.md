# Running Manifest at UBC: a guide for the DevOps team

*First draft, 2026-12-24, by the Manifest team (LTIC). It is here to start a conversation. Nothing in it has run on Kubernetes yet.*

**Manifest lets a UBC instructor describe a web app in plain words, and get it built, running and signed in to with CWL.** An AI agent writes the code. Manifest builds it, deploys it and keeps it contained. The instructor never sees a container.

Four things to know first:

1. **You would run one platform, and it runs other people's apps.** The platform's parts are few and known. The apps are many, appear at any hour, and contain code that no person has reviewed.
2. **Containment comes first.** Where ease of deployment and containment disagree, we choose containment.
3. **Manifest creates workloads itself, all day.** That needs a clear line between what Argo CD owns and what Manifest owns. It is the first thing we would like to settle with you ([section 5](#5-argo-cd-and-manifest-who-owns-what)).
4. **Today everything runs on one laptop, with Docker.** The Kubernetes half is not written. [Section 9](#9-what-is-not-ready) lists what is missing.

Each claim about the future is marked: **Decided** (in the approved platform design), **Proposed** (our suggestion, yours to change) or **Open**.

## 1. The whole thing on one page

```mermaid
flowchart TB
  people["Instructors, students"]
  subgraph platform["The platform: few parts, managed by Argo CD"]
    edge["Edge (Caddy)<br/>internal and public"]
    front["Manifest app<br/>what instructors use"]
    cp["Control plane<br/>projects, builds, releases, secrets"]
    pg[("Postgres")]
    llm["AI gateway (LiteLLM)"]
    idp["Test sign-in (SimpleSAMLphp)"]
    supply["Image registry, npm mirror"]
  end
  subgraph apps["Instructors' apps: many, created by the control plane"]
    app["One app, one environment:<br/>app, its MongoDB, its outbound proxy"]
  end
  subgraph work["Short-lived, created on demand"]
    build["Image builds and scans"]
    room["Rooms for the coding agent"]
  end
  ubc["UBC: CWL, AI Gateway, email"]

  people --> edge
  edge --> front
  edge --> cp
  edge --> app
  front --> cp
  front --> llm
  cp --> pg
  cp -->|creates| app
  cp -->|creates| build
  cp -->|creates| room
  build --> supply
  app --> llm
  room --> llm
  room --> supply
  llm --> ubc
```

| Part | What it is | Trust |
|---|---|---|
| **Manifest app** (`manifest-app`) | The website instructors use. It talks with them, writes the plan, and directs the AI agent that writes the code | Ours |
| **Platform** (`manifest`) | The control plane and the services around it. It owns projects, source, builds, releases, approvals, hostnames, secrets, sign-in registrations and AI keys | Ours |
| **Instructors' apps** | Node and MongoDB web apps, one container image each, all made from one template | **Not trusted.** Written by an AI, used by real students |
| **Coding rooms** | A place where an AI agent writes and tries one app | **Not trusted at all** |

## 2. Environments

Two different things are called "environments". Please keep them apart.

### The three environments of an instructor's app

Every app can have three. **One Manifest runs all three.** *(Decided)*

| | **Test** | **Staging** | **Production** |
|---|---|---|---|
| Name in our code | `sandbox` | `staging` | `production` |
| For | Trying a draft, with made-up people | Trying it with real people at UBC | Real courses |
| Sign-in | **Our test sign-in**, with made-up users | **UBC's real staging CWL**, `authentication.stg.id.ubc.ca` | **UBC's real production CWL**, `authentication.ubc.ca` |
| Other UBC services, as we add them (Canvas, the academic API) | A stand-in or test version | UBC's real staging services | UBC's real production services |
| Who can reach it | Internal only | Internal only | Public |
| Hostname | `<app>.manifest.sandbox.apps.ltic.ubc.ca` | `<app>.manifest.staging.apps.ltic.ubc.ca` | `<app>.manifest.apps.ltic.ubc.ca` |
| Data | Disposable | Kept, can be reset, not backed up | Kept and backed up |
| Copies running | 1 | 1 | 1 to 3, by the size of the audience |
| Before it can run | Nothing | A registration with UBC IAM before anybody can sign in | IAM registration, privacy assessment, scans, a rehearsal, an administrator's approval |

- **An app's environments never share anything**: each has its own database, network, secrets and AI key.
- **Production runs the exact image that staging ran**, by digest. We never rebuild for production.
- **Each app needs its own CWL registration**, one for staging and one for production. People at UBC IAM review them.

### Where Manifest itself runs

*(Proposed)* Two installations:

| Installation | For | Its own sign-in |
|---|---|---|
| **Non-production** | Trying a new version of Manifest before instructors get it | Staging CWL |
| **Production** | Instructors. It holds all three environments of their apps | Production CWL |

So a *staging app* runs in *production Manifest*. If you would rather put instructors' production apps on a different cluster from their test and staging apps, please say so early: the design does not cover that yet.

## 3. What runs, and what it keeps

| Component | What it does | Keeps | Notes for Kubernetes |
|---|---|---|---|
| **Control plane** | The API, and everything that creates or stops an app. Node | Rows in Postgres. Git repositories on disk, unless GitHub holds them | **One copy only.** A second one starting on the same database marks the first one's builds as failed. No rolling update: stop, then start |
| **Manifest app** | The instructors' website and its server. Node | One SQLite file | **One copy only**, with a volume. A restart pauses work in progress, and the instructor carries on |
| **Console, admin UI** | Smaller web pages for the platform and its administrators | Nothing | Static files once built |
| **Postgres 16** | Three databases: control plane, AI gateway, test sign-in | Everything important | Separate servers or databases in production. **Your managed Postgres would suit us** |
| **Edge** (Caddy, our own build) | Routes each hostname to the right app, limits request rates | Nothing. Routes are put back when the control plane starts | Two entrances, internal and public. See [section 4](#4-network) |
| **AI gateway** (LiteLLM) | Gives each app its own key, budget and list of models | Rows in Postgres | Can be reached by apps, so its administration must be limited by key. It is |
| **Test sign-in** (SimpleSAMLphp) | Made-up users for the test environment | Rows in Postgres | Never used by staging or production at UBC |
| **Image registry** | Images of instructors' apps | Images | Only the builder may push, with a token for one repository at a time |
| **npm mirror** (Verdaccio) | The only source of packages for builds | Cached packages, and a few of UBC's own | Apps never install from the public registry directly |
| **Builder** | Rootless BuildKit, then a scan (Grype) and a list of contents (Syft) | A cache | One per build, then destroyed. Rootless BuildKit may need a relaxed seccomp or AppArmor profile on your nodes: to check with you |

The laptop also runs its own DNS, a mail catcher, a local AI model and a pretend GitHub. **None of those come to UBC.**

**What the platform needs to reach outside the cluster:** UBC's CWL (staging and production), UBC's AI Gateway and any on-campus models, an SMTP relay, GitHub if you choose it for source, the npm registry (the mirror alone), a container registry for base images, and the scanner's vulnerability database.

## 4. Network

**The rule is deny by default, in and out, for everything we did not write.** *(Decided)*

| From | May reach | Must never reach |
|---|---|---|
| An instructor's app | Its own MongoDB, its own outbound proxy, the AI gateway if it uses AI | Other apps, the control plane, Postgres, the Kubernetes API, cloud metadata addresses, UBC management networks |
| An app's outbound proxy | The hostnames that app declared, plus the npm mirror, AI gateway and test sign-in | Everything else |
| The builder | The npm mirror and the image registry | Everything else, the control plane included |
| A coding room | One small proxy of its own ([section 8](#8-the-room-where-the-coding-agent-works)) | Everything else, the internet included |

- **Outbound rules use hostnames**, such as `api.ubc.ca`. A standard `NetworkPolicy` cannot do that. Today each app has a small proxy beside it. That can stay, or your network plugin may do it better.
- **Internal and public traffic have separate entrances.** Test and staging are attached only to the internal one, so a mistaken rule cannot expose them. *(Decided)*
- **The edge has to change a route within a deploy.** Manifest starts the new version, proves it answers, moves the route, then lets the old one finish its requests, for up to two minutes. *(Proposed)* Keep our Caddy inside the cluster, behind your load balancers, and let Manifest drive it as it does now.
- **The edge must see the visitor's real address**, because it limits requests per address.
- **Long-lived connections**: the platform uses WebSockets and streamed AI answers. Please do not buffer them or cut them short.

**Certificates and DNS.** *(Decided)* One wildcard name and one wildcard certificate for each of the three zones in section 2. No certificate per app. Manifest's own pages (`app`, `console`, `admin`, `idp`) use names in the production zone. Later, an instructor may also bring a domain of their own for production.

## 5. Argo CD and Manifest: who owns what

Argo CD keeps a cluster equal to what is in Git. Manifest creates, replaces and removes workloads by itself, within minutes of an instructor pressing a button. If both manage the same objects, they will fight.

**Our proposal:**

| Argo CD owns | Manifest owns |
|---|---|
| The platform's parts in section 3 | Every instructor's app: its workload, database, volume, network rules and route |
| Namespaces, permissions, quotas and policies **for** the platform | Builds |
| The rules that every app's workload must meet, enforced by the cluster | Coding rooms |
| Versions of Manifest itself | Which version of an app is live |

- **Manifest talks to the Kubernetes API**, with a service account that can manage only the namespaces it made. Argo CD does not track those.
- *(Proposed)* **One namespace for each app and environment.** It holds the app, its database and its proxy, so quotas and network rules have a natural edge. With 500 apps that is up to 1,500 namespaces.
- **Please enforce our limits as well.** If Manifest had a fault, or somebody took it over, admission policies you control (Pod Security *restricted*, Kyverno or similar) would still hold.

**The alternative** is for Manifest to write each app's manifests to a Git repository and let Argo CD apply them. That gives you one history of everything. It also makes each deploy wait for a sync, and moves the "prove it answers, then switch" step out of Manifest's hands. We lean towards the first, and would like your view.

We have assumed Argo CD. If you also use Argo Workflows or Rollouts, builds may fit the first.

## 6. Secrets and Vault

There are two kinds, and they need different answers.

**The platform's own secrets: a short, fixed list. These belong in Vault.** *(Proposed)*

| Secret | Used by |
|---|---|
| **Master key**, a file that opens every app's stored secrets | Control plane |
| **Master secret**, from which every app's database password is worked out. Changing it locks every app out of its database | Control plane |
| Database passwords | Control plane, AI gateway, test sign-in |
| Session and build secrets | Control plane |
| Private key for Manifest's own CWL registration | Control plane |
| Key that signs image registry tokens | Control plane |
| AI gateway's administrator key | Control plane, AI gateway |
| Credential for UBC's AI Gateway | AI gateway only |
| GitHub App key and webhook secret, if used | Control plane |
| Signing key and administrator password of the test sign-in | Test sign-in |
| Key that seals the Manifest app's stored tokens | Manifest app |

All of them are read from an environment variable or a file, so a Vault agent or the External Secrets Operator should fit without a change to our code. We have not tried either.

**The apps' secrets: many, made by Manifest as it works.** Each app and environment has a session secret, a CWL private key, an AI key, and anything the instructor adds, such as a key for another service. Manifest keeps what it must store encrypted in Postgres, under the master key. *(Decided)* Database passwords are not stored: they are worked out from the master secret.

- **The master key and the Postgres backups must never be in the same backup.** Together they open everything. *(Decided)*
- *(Proposed)* Start with Vault holding the platform's own list above, the master key and master secret included, and leave the apps' secrets in Postgres. Moving the apps' secrets into Vault, or having Vault do the encryption, can come later.
- **Production CWL private keys are the most valuable secrets we hold.** Each is registered with UBC IAM and lasts for years.
- **Open:** how an app's secrets reach its pod. Kubernetes Secrets are simplest, if yours are encrypted at rest.

## 7. What one instructor's app looks like

| | |
|---|---|
| Image | Node 24 on Alpine, from our template. Nobody writes their own Dockerfile |
| Runs as | User 10001, no capabilities, no privilege escalation, read-only root filesystem, default seccomp. We expect it to pass Pod Security *restricted* |
| Resources, by default | 0.5 CPU, 512 MB of memory, 256 processes, 2 GB of disk |
| Health | `GET /healthz` |
| Database | Its own MongoDB 7, one copy, with a volume and up to 512 MB of memory. Not shared with any other app |
| Settings | Environment variables, and its CWL key as a file |
| State | None in the container. Sessions are in its database, so it can run as several copies |

**For sizing:** an app and its database use up to about 1 GB of memory for each environment, plus a proxy of 64 MB. We expect a pilot of a few apps, and have designed for about 500. **Apps cannot sleep yet**, so for now every deployed environment runs all the time.

**Turn these off for every app's pod:** the service account token, the service environment variables Kubernetes adds, and any host path or host network. An app has no reason to know that it is on Kubernetes.

**Processor type:** our laptops are ARM and we expect your nodes to be x86. Every image must be built again at UBC. Manifest refuses to send an image built on a laptop to a remote target. *(Decided)*

## 8. The room where the coding agent works

*This summarizes a trial we ran on 2026-12-23 and 24, on a laptop. It was not run on Kubernetes or on a UBC server.*

An AI coding agent installs packages, runs programs and opens a browser, all by itself. We treat everything in its room as hostile. **We asked: can it still do its work in a container that reaches almost nothing? It can.**

**How the room is made.** Three containers for each piece of work:

- **The agent**, on a private network with no way out.
- **The door**, a small proxy. It is the only thing the agent can talk to. It passes on two kinds of request, AI models and npm packages, and checks each one. It alone holds the AI key, so the agent never sees it.
- **A database**, for trying the app.

**What we found:**

| Question | Result |
|---|---|
| Could the agent reach what it must not? | **No.** About 140 attempts on the internet, the platform, its database, the laptop and another room were all refused |
| Could it still build apps? | **Yes**, in four runs out of four, of two different apps. The larger had 26 agreed features. The door refused nothing it needed |
| What if it is killed, or the room stops? | It was working again within 13 seconds, in the same conversation |
| Does it work under **gVisor**, a stronger wall? | **Yes**, once, for one small app in this trial. A large one has not been tried, nor the rooms as they are built now |
| How long, and how much? | 6 to 20 minutes, and about 0.60 to 2.60 USD in AI use, to build each app |

**What a room needs from a cluster:**

| Need | Why |
|---|---|
| 4 GB of memory and 2 CPUs for the agent (it used about 1 GB), 512 MB each for the door and the database | Measured on the larger app |
| **1,024 processes.** In Kubernetes this is usually set for a whole node | It used 414, and a browser needs many |
| **A limit on disk** | Nothing limited it on the laptop. A full disk could stop everything else on the machine |
| **No DNS inside the room.** Give it the door's address directly | Names are a way to carry data out |
| The door may reach the AI gateway and the npm mirror, **and nothing else** | It is the most exposed part. Whoever took it over would reach whatever it can reach |
| **gVisor** (a `RuntimeClass`) before real instructors use it | An ordinary container shares its kernel with its neighbours. We did not test for faults in a kernel |
| MongoDB stopped properly before its container | A sudden stop lost the last record in 6 of 15 tries |

Under gVisor, running out of memory or processes ends the whole room, not only the program. Its files survive, and the work can go on.

**The closed room is in the product now** (since 2026-12-30), on Docker. The control plane makes the rooms, and the coding agent builds everybody's apps in them unless the Manifest app is told otherwise. It has run only on our laptop, for our own test accounts. The Kubernetes half of it is not written.

**A room is taken for longer than the build.** Before a new app is built, the agent draws three mock-ups of it, in a room of its own. That takes about eight to ten minutes, and about 2 USD in AI use. Each change that the instructor asks for there takes some 6 to 12 minutes more, and there are two at most. Each room goes when its drawing is done, before the build asks for one, and the instructor looks at the mock-ups with no room held.

So for the number of rooms:

- One person still has one room at a time, and their drawing and their build never run together.
- A new app uses rooms for about twice as long as its build alone. **Where you would have planned for 10 rooms for builds at a busy hour, plan for about 20** *(Proposed: it is worked out from a few runs on a laptop)*.
- With too few, nothing fails. People wait in line, and read that they do.

**Two settings matter before anybody uses it:**

| Setting | On | What to know |
|---|---|---|
| `MANIFEST_APP_BUILDER=ours` | Manifest app | **Set this on a first deployment that has no rooms.** It gives everybody our older builder, which writes code without running anything and needs no room. Without it every instructor waits, and reads that we can't start work on their app just now. So **the rooms need not hold up a first deployment**, but this setting must be there |
| `MANIFEST_ROOM_WALL=gvisor` | Control plane | **Real instructors need this one** *(Decided)*. The other value, `container`, is for a developer's machine and test accounts. With neither, no room opens. **The Manifest app does not check which wall there is**, so a wrong value here gives no warning there |

## 9. What is not ready

We would rather you heard this from us now.

| Gap | What it means |
|---|---|
| **No Kubernetes driver** | Manifest creates workloads through one interface with a suite of tests that any driver must pass. Only the Docker one exists. **This is the largest piece of work, and it is ours** |
| **No images, charts or pipeline for our own parts** | The control plane and the Manifest app run as plain programs on a laptop. The Manifest app still serves its pages from a development server, and has laptop addresses in its code |
| **One copy each** of the control plane and the Manifest app | A restart is a short outage of Manifest. Instructors' apps keep running |
| **Routes do not come back by themselves** if the edge restarts alone | They return when the control plane restarts, or at an app's next deploy |
| **No backups of the apps' databases** | The design asks for them in production. We must have them before the first real course |
| **Apps do not sleep** when nobody uses them | Costs grow with the number of apps, not with their use |
| **Monitoring is Manifest's own** | It records events and incidents for instructors. Nothing is exported to your tools yet |
| **No independent security review** | Needed before the first public app |

## 10. What we would like to decide with you

**Most important first.** The first four change what we build.

1. **Is it Kubernetes?** Our design still lists "Kubernetes or RHEL 9 virtual machines" as undecided. Which cluster, version and distribution?
2. **May Manifest create workloads through the Kubernetes API**, as in [section 5](#5-argo-cd-and-manifest-who-owns-what)? May it create namespaces?
3. **Which network plugin do you run?** Does it enforce `NetworkPolicy`, and can it filter outbound traffic by hostname?
4. **One cluster or more?** Must production apps be apart from test and staging, or public apart from internal?
5. **How do your workloads get secrets from Vault** today: an agent, the CSI driver, or External Secrets? Is etcd encrypted?
6. **Which of these do you already run that we should use:** Postgres, an image registry, an npm mirror, S3-style storage for backups, an SMTP relay?
7. **How should traffic arrive?** Can we have an internal and a public load balancer, three wildcard names, and three wildcard certificates? Who renews them?
8. **How do instructors off campus reach the internal side:** by VPN?
9. **Is gVisor possible** on some nodes, or another stronger runtime?
10. **What storage is there** for many small volumes, with limits and snapshots?
11. **Where do logs, metrics and alerts go**, and who is called when an instructor's app fails at night?
12. **Where should source code live:** a UBC GitHub organization, or Git repositories that Manifest keeps?

**For others at UBC.** Each takes weeks, and none has been asked for yet:

| Needed | From |
|---|---|
| A CWL registration for Manifest itself, and access to the staging CWL | UBC IAM |
| A privacy assessment for Manifest itself | Privacy Office |
| Whether an app's staging needs a privacy assessment of its own, since real people use it | Privacy Office |
| Whether data at the *high* level may go to AI models outside Canada | Privacy Office, Information Security |
| A security review | Information Security |

## 11. A possible order of work

*(Proposed)*

1. **Agree on questions 1 to 4.** An hour together, with a demonstration.
2. **We package our own parts** as images, with a chart or Kustomize files in Git, and secrets from Vault.
3. **We write the Kubernetes driver**, against a small test namespace of yours.
4. **Non-production Manifest, test environment only.** Made-up users, no UBC registration needed. This proves the network rules, builds and deploys.
5. **Add staging**, once UBC IAM has registered Manifest and a first app.
6. **Add production**, with backups, monitoring, a security review and one real course.
7. **Add coding rooms** under gVisor, and take `MANIFEST_APP_BUILDER=ours` away. Until then it stays set ([section 8](#8-the-room-where-the-coding-agent-works)).

## Words we use

| Word | Meaning |
|---|---|
| **Project** | One instructor's app, across its environments |
| **Build** | An image made from one version of the code |
| **Release** | A build with its settings, fixed for ever |
| **Blueprint** | The template every app starts from |
| **`manifest.yaml`** | A file in each app that says what it needs: database, sign-in details, outbound hosts, AI models, sensitivity of its data. **It is not a Kubernetes manifest** |
| **Driver** | The part of the control plane that creates workloads |

## Where this comes from

- **The platform's design**, in the `manifest` repository: `docs/superpowers/specs/2026-08-29-manifest-platform-design.md`. Sections 9 (sign-in), 11 (how apps run), 12 (network and secrets), 13 (releases), 20 (security) and 23 (hostnames) matter most here. Where this guide and the design differ, the design is right.
- **What we wait on from UBC**: `docs/external-track.md`, in the same repository.
- **The coding room**: the trial's own findings, which we can share, and its plan, [`plans/2026-12-23-pi-in-the-sandbox.md`](./plans/2026-12-23-pi-in-the-sandbox.md).
