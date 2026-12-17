// Versi engine — dibaca terus dari package.json masa build
// (resolveJsonModule), jadi sentiasa sepadan dengan versi sebenar.
import pkg from "../../package.json";

export const APP_VERSION: string = pkg.version || "0.0.0";
