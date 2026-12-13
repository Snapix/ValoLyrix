import { Buffer } from 'buffer';

// Some media metadata dependencies still reference Node's Buffer global.
// Install it before the application and its parser modules are evaluated.
if (typeof globalThis !== 'undefined') globalThis.Buffer = Buffer;
if (typeof window !== 'undefined') window.Buffer = Buffer;
