/** A problem with an import. Its message is written for the user. */
export class ImportError extends Error {}

/** The platform won't show us the video, so nothing was read and the import isn't counted. */
export class BlockedError extends ImportError {}
