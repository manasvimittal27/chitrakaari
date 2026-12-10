/**
 * English UI strings. Every user-facing string for a feature lives here so Hindi (hi.ts, Phase 5)
 * can mirror the same shape. Keep sentences warm, short and free of jargon.
 */
export const en = {
  create: {
    title: "Make a portrait",
    stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
    back: "Back",
    continue: "Continue",
    startOver: "Start over",
    subject: {
      heading: "Who are you painting?",
      nameLabel: "Their first name",
      namePlaceholder: "e.g. Asha",
      nameHint: "Only used on your gift.",
      nameError: "Please add their first name (up to 40 letters).",
      relationshipLabel: "They are your…",
      relationshipError: "Please choose one.",
      relationships: {
        partner: "Partner",
        parent: "Parent",
        grandparent: "Grandparent",
        sibling: "Sibling",
        friend: "Friend",
        myself: "Myself",
      },
    },
    photo: {
      heading: "Add a photo",
      lead: "A clear photo of one face, looking at the camera, works best.",
      privacy: "Your photo stays on your phone. We only save the outline we draw from it.",
      camera: "Take a photo",
      gallery: "Choose from gallery",
      formats: "JPEG, PNG, WebP or HEIC, up to 15 MB.",
      reading: "Reading their face…",
      stages: {
        decoding: "Opening the photo…",
        loading_models: "Getting ready (the first time takes a little longer)…",
        finding_face: "Reading their face…",
        segmenting: "Finding hair, face and clothes…",
        checking: "Checking the light and focus…",
      },
      slow: "This phone is taking a little longer. Hang on, it is still working.",
      tryAnother: "Try another photo",
    },
    rejected: {
      no_face: {
        title: "We couldn't find a face",
        fix: "Try a photo where their face is clearly visible and facing the camera.",
      },
      too_many_faces: {
        title: "We see more than one face",
        fix: "Pick a photo of just them, or crop the others out first.",
      },
      face_too_small: {
        title: "Their face is a bit small",
        fix: "Try a closer photo, where the face fills more of the picture.",
      },
      head_turned: {
        title: "Their head is turned or tilted",
        fix: "A photo where they look straight at the camera works best.",
      },
      too_blurry: {
        title: "This photo is a little blurry",
        fix: "Try a sharper photo, taken with a steady hand.",
      },
      too_dark: {
        title: "This photo is too dark",
        fix: "Try one taken in daylight or a well-lit room.",
      },
      unsafe: {
        title: "We can't use this photo",
        fix: "Please choose a photo where they are dressed, like an everyday portrait.",
      },
      unreadable: {
        title: "We couldn't open this file",
        fix: "Please choose a JPEG, PNG, WebP or HEIC photo.",
      },
      too_large: {
        title: "This photo is too large",
        fix: "Please choose a photo under 15 MB.",
      },
      failed: {
        title: "Something went wrong reading the photo",
        fix: "Please try again, or try a different photo.",
      },
    },
    frame: {
      heading: "Frame the face",
      lead: "Pinch to zoom and drag to move. Keep the whole face inside the frame.",
      zoomIn: "Zoom in",
      zoomOut: "Zoom out",
      reset: "Re-centre",
      previewAlt: (name: string) => `Photo of ${name}, framed for the portrait`,
    },
    consent: {
      heading: "Before we begin",
      permission: "I have this person's permission to use their photo",
      adult: "I am 18 or older",
      privacy: "Your photo stays on your phone. We only save the outline we draw from it.",
      required: "Please tick both boxes to continue.",
      submit: "Continue to styles",
      submitting: "Saving…",
      rateLimited: "You've started a lot of portraits today. Please try again tomorrow.",
      failed: "We couldn't save this just now. Please check your connection and try again.",
    },
    style: {
      heading: "Pick a style",
      intro: "More art styles from across India are coming soon.",
      classic: {
        name: "Classic line",
        description: "One clean, gently tapered line, like a portrait drawn with a good pen.",
        choose: "Draw it in Classic line",
      },
    },
  },
  outline: {
    title: "Your outline",
    drawing: "Drawing the outline on your phone…",
    ready: "Here is the outline. Adjust it until it feels like them.",
    likeness: "Likeness boost",
    likenessHint: "Gently strengthens what makes their face theirs.",
    detail: "Detail",
    detailHint: "Adds fine lines on clothes and jewellery.",
    off: "Off",
    useThis: "Use this",
    startAgain: "Start again",
    saving: "Saving your outline…",
    missing:
      "We couldn't find this photo on this phone. Photos stay on the phone they were added on.",
    failed: "Something went wrong while drawing. Please try again.",
    retry: "Try again",
    uploadFailed: "Saved on this phone. We'll finish uploading when you're back online.",
    alt: "Line drawing of the portrait",
  },
} as const;

export type Messages = typeof en;
export const messages: Messages = en;
