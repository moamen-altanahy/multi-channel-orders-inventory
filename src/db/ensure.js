// db/ensure.js lives at the repository root and the deployed function requires it as ../db/ensure.
// The TypeScript source sits one directory deeper, so this shim keeps the same require working in
// the tests and in the typecheck without moving the file the host ships.
module.exports = require("../../db/ensure");
