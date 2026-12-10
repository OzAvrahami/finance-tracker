# Finance Tracker agent instructions

Read and follow [the GitHub Development Standard](docs/github-development-standard.md) before implementation or Issue/Project updates. Its [Release / Version gate](docs/github-development-standard.md#release--version-gate) is required on every implementation/verification Issue handoff and final report, including documentation-only work. Resolve impact before Verify, report every gate field explicitly, and leave owner acceptance Pending until confirmed. Apply the canonical rules for Unreleased, grouped candidates and deferred release preparation; do not duplicate the policy here.

Use the existing Project item and workflow; preserve Priority and unrelated metadata. The owner performs Git commits. Preserve local work, and follow the standard's authorization boundaries for staging, pushes, tags, publication and production actions.

For owner reviews, prefer the normal application running locally with its frontend and backend. Do not create another synthetic preview unless explicitly requested, or expand a release-preparation task into environment setup.

For every new installable FlowLink owner-device build, follow the [owner-device build versioning rule](ios/FlowLink/README.md#owner-device-build-versioning). Increment the app build number; never reuse an already-installed number.

## Domain architecture

Place new domain-owned backend code under `server/modules/<domain>/` and frontend code under `client/src/features/<domain>/`. Organize files by cohesive domain responsibility. Document each domain's owner, public interfaces and dependency boundaries at its entry point.

Before implementing a new domain or substantially expanding an existing one, inspect the current architecture. Present the proposed file tree, responsibilities, public interfaces, test discovery and runtime packaging implications. Obtain owner approval for material architectural decisions before implementation. Substantial domain implementations in generic legacy controllers, services, pages or utilities require an explicitly approved architectural exception.

Cross-domain callers use documented public interfaces or explicitly approved injected contracts. Keep runtime dependencies acyclic. Document each temporary compatibility adapter's owner, purpose and retirement criteria. Architecture verification is a mandatory acceptance gate for substantial domain implementations. Apply this rule prospectively. Refactoring another existing domain requires separate scope.
