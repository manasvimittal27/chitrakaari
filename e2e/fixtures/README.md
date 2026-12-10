# e2e fixtures

| File           | Source                                                                                                                                | License                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `portrait.jpg` | Official White House portrait (2012), as used in MediaPipe's own test assets (`storage.googleapis.com/mediapipe-assets/portrait.jpg`) | Work of the US federal government: public domain |

No customer photos are ever used as fixtures. Other cases (no face, two faces, blurry, dark) are
generated from `portrait.jpg` inside the browser by `helpers/photos.ts`.
