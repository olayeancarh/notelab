// Every size, length and count in the spec, in one place. The validators and the Swagger
// documentation classes both import this file, so the checks and the docs cannot disagree.
export const LIMITS = {
  bodyMaxBytes: 200 * 1024,
  uploadRequestMaxBytes: 1024 * 1024,
  fileMaxBytes: 102_400,
  attachmentsMax: 3,
  nameMin: 2,
  nameMax: 40,
  emailMax: 254,
  passwordMin: 8,
  passwordMax: 64,
  titleMin: 1,
  titleMax: 100,
  descriptionMax: 1000,
  searchMax: 100,
  pageSizeDefault: 10,
  pageSizeMax: 50,
} as const;
