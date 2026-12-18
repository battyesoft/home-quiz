'use strict';
// CJS shim for uuid@14 (ESM-only) so Jest can require() it.
// Uses Node's built-in crypto.randomUUID() which produces RFC-4122 v4 UUIDs.
const { randomUUID } = require('crypto');
module.exports = { v4: randomUUID };
