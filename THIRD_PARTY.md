# Third-party material

This project is independent of Magpie, OpenAI and Dubias. Our diagnostics use the documented local Magpie HTTP contract; no Magpie or Codex binaries, subscriptions, credentials, or live-account observations are redistributed.

- **Dubias / lmfpd-sdk**, © 2026 xqy2006 and contributors. The files in `vendor/lmfpd-sdk/` are the unmodified **lmfpd-sdk@0.4.0** npm release, including its original MIT license. npm tarball integrity: `sha512-52/YwtjEc48XfZEOMHjRPtSFiAxvi8D5IFXFuWLrw6haxM0RmEMmd23vDMMyz4J86ej2O4au2EQ6RLVpoiscuA==`. [Release](https://www.npmjs.com/package/lmfpd-sdk/v/0.4.0).
- **Reference data and test vector**: `vendor/dubias-data/unified_bank.json` and `shared_detector.bin` are original git blobs from [Ikaleio/dubias, commit cf93e0b](https://github.com/Ikaleio/dubias/tree/cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b/data). Its [MIT license](vendor/dubias-data/LICENSE) is reproduced with the data. `test/dubias-conformance.json` is an excerpt of the same commit's [SDK scoring conformance file](https://github.com/Ikaleio/dubias/blob/cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b/sdk/conformance/analyze.json), used solely for offline analyzer parity tests. It is not a recording from a user's account.
- Reference snapshot includes GPT-6.3 Astra and GPT-6 Luna. Coefficients, class names and rankings belong to the upstream method and are not endorsements or authenticated model identities.
- Reproducibility: `npm run verify` checks the two raw data blobs and SDK entrypoint against SHA-256 in `lib/bank.mjs`. Files are not transformed during checkout. To refresh deliberately, choose an upstream commit, replace both blobs together, update package/lock and corresponding hashes/manifest, verify both target labels, then rerun conformance and host smoke tests. No tool automatically contacts a data publisher.

See [LICENSE](LICENSE) for the plugin author's code.
