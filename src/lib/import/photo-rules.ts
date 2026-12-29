// Shared by the upload form and the server.
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const DAILY_PHOTO_IMPORTS = 10;
/** The longest side the AI can make use of, in pixels. */
export const READING_SIZE = 2576;

export const WRONG_PHOTO_TYPE = "Choose a JPG, PNG or WebP photo.";
export const PHOTO_TOO_LARGE = "That photo is over 10 MB. Choose a smaller one.";
