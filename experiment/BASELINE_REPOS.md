# Baseline repositories (Phase 1, pre-freeze)

Public repositories (approved public by the experiment owner). Tag pushes are refused by this session's git proxy (HTTP 403); local tags are listed as commits instead.

## nextjs — https://github.com/rkendel1/nextjs-bench-app

```
7c6bbc3f0f594e51be44b64cd62484c29352458a normalize(N2): server-side owner-only check for inviteTeamMember/removeTeamMember
013ff652dc2a4334c0ba76a19934d749cdec8c02 normalize(N1): remove Stripe/pricing (payments excluded by SHARED_SPEC); drop stripe columns via migration 0001; npm lockfile authoritative
fbd54c828052decf93e3a3ed179b6745456c2587 Update benchmarking, transcripts, and Stripe configs
486e85999428a8229c54dc256318bdd594956dbc Initial commit: Next.js vs Wasp SaaS starter token comparison
```
Local tags: reference-import=fbd54c8 

## wasp — https://github.com/rkendel1/wasp-bench-app

```
390cd4d66c6f180b8a2c7194320ea0c19cd18374 normalize(W2): server-side owner-only check for inviteTeamMember/removeTeamMember
fc003db0eaecdc31bf07dbc0c3e9cc2684864c40 normalize(W1): remove Stripe/pricing (payments excluded by SHARED_SPEC); drop stripe columns via migration
002a19d72b8672c9840255178be99f0ad10e9092 parity update
394397fcbc45716b206c74a0943f3b200d36ca35 Update benchmarking, transcripts, and Stripe configs
2472e90765b18d99247f16cf52581e3c625051e7 Add AI generation metrics and measurement tools
d323cebd230e8e2853d4dcf86ae80b4d1ec98dbb Initial commit: Next.js vs Wasp SaaS starter token comparison
```
Local tags: reference-import=002a19d 

## feltkit — https://github.com/rkendel1/feltkit-bench-app

```
695784cb759b23987b4ff9a2ca5bae3d4dd42d12 baseline(F3): activity page shows the signed-in user's own events (limit 10), matching the reference apps
b6cc3fdd0cd174cc34ef908720fd2c88f3440733 baseline(F2): team SaaS on FeltKit tenancy: owner/member roles, auto team on sign-up, invitations (with verify path), member removal, tenant-scoped activity (client-attested), dashboard pages
4d6a5a5e5fb7c9bf8ed4b02463f08284ce3f7af9 baseline(F1): remove tasks-starter domain (projects/tasks/inbox, native app, theme, webllm deps); commit npm lockfile (scaffold ships none)
e41fe8fbc15fb04a0435dc47881ea1c26db3fc8a scaffold: npm create feltkit@0.6.3 tasks -- --template tasks
```
Local tags: scaffold-tasks-0.6.3=e41fe8f 

Status: candidate baselines; frozen only after the acceptance suite has run on all three and the Phase 1 gate is approved.
