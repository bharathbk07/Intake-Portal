# Veritas NFT Experience 2.0 — Visual Asset Library

## Generated Raster Assets (`src/assets/images/`, bundled via ES imports in `src/components/ui/veritasAssets.ts`)
| Key | File | Aspect | Usage |
| --- | --- | --- | --- |
| `heroIntelligence` | `veritas_hero_intelligence_1797967590433.jpg` | `16:9` | Public landing hero (`PublicLandingView`) |
| `trackPerformance` | `veritas_track_performance_1797967590959.jpg` | `4:3` | Performance track card |
| `trackResilience` | `veritas_track_resilience_1797967593384.jpg` | `4:3` | Resilience track card |
| `trackSecurity` | `veritas_track_security_1797967592800.jpg` | `4:3` | Security track card & AuthGate split visual |
| `trackE2e` | `veritas_track_e2e_1797967593034.jpg` | `4:3` | End-to-End track card |
| `emptyKnowledge` | `veritas_empty_knowledge_1797967593861.jpg` | `1:1` | Empty knowledge/architecture/sync states & fallback track visual |

## Custom Geometric SVG Illustrations (`public/assets/illustrations/empty-states/`)
| Key | Path | Usage |
| --- | --- | --- |
| `submissionSuccess` | `/assets/illustrations/empty-states/submission-success.svg` | Public intake submission confirmation |
| `noRequests` | `/assets/illustrations/empty-states/no-requests.svg` | Empty reviewer/team task views |
| `syncAuthRequired` | `/assets/illustrations/empty-states/sync-auth-required.svg` | Unmapped/auth-gated source scopes |

All assets contain zero text, zero watermarks, and zero human figures. Raster assets are ES-imported so Vite hashes and bundles them into `dist/assets/`.
