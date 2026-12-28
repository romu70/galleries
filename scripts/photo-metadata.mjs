#!/usr/bin/env node
// What a newly published photo may carry besides its pixels: dates and location, nothing about the
// phone, its owner or the people in the picture. The colour profile and the orientation stay
// too, because the photo would not display correctly without them.
//
// Photos published before this rule (2026-12-28) are left as they are.
//
// Usage: node scripts/photo-metadata.mjs <file>...            check these files
//        node scripts/photo-metadata.mjs --clean <file>...    remove the rest, without
//                                                             re-encoding the pixels, then check
//        node scripts/photo-metadata.mjs --changed <git ref>  check the photos added or changed
//                                                             since that ref, e.g. origin/main
// Exits 1 when a photo carries anything else. Requires exiftool.

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLISHED = ["fonts", "streetarts"].map((c) => `src/content/${c}/images`);

const DATES = [
  "DateTimeOriginal", "CreateDate", "ModifyDate",
  "OffsetTimeOriginal", "OffsetTimeDigitized", "OffsetTime",
  "SubSecTimeOriginal", "SubSecTimeDigitized", "SubSecTime",
  "GPSDateStamp", "GPSTimeStamp",
];
const LOCATION = [
  "GPSLatitude", "GPSLatitudeRef", "GPSLongitude", "GPSLongitudeRef", "GPSAltitude", "GPSAltitudeRef",
];
const DISPLAY = ["Orientation", "ColorSpace"];
const KEPT = [...DATES, ...LOCATION, ...DISPLAY];

// Tags exiftool has to write for the EXIF block to be valid. They say nothing about the photo.
const STRUCTURE = [
  "XResolution", "YResolution", "ResolutionUnit", "YCbCrPositioning",
  "ExifVersion", "ComponentsConfiguration", "FlashpixVersion", "GPSVersionID",
];
const ALLOWED_EXIF = new Set([...KEPT, ...STRUCTURE]);
const ALLOWED_PNG = new Set([
  "ImageWidth", "ImageHeight", "BitDepth", "ColorType", "Compression", "Filter", "Interlace",
  "Gamma", "SRGBRendering", "ProfileName", "BackgroundColor", "Transparency",
  "WhitePointX", "WhitePointY", "RedX", "RedY", "GreenX", "GreenY", "BlueX", "BlueY",
]);

/** Is this exiftool tag ("Group:Name", -G1) allowed in a published photo? */
export function isAllowed(tag) {
  const [group, name] = tag.split(":");
  if (!name) return true; // SourceFile
  // Facts about the file itself, values exiftool computes, and the colour profile.
  if (["ExifTool", "System", "Composite", "JFIF", "Adobe"].includes(group)) return true;
  if (group === "File") return name !== "Comment";
  if (group.startsWith("ICC")) return true;
  if (["IFD0", "ExifIFD", "GPS"].includes(group)) return ALLOWED_EXIF.has(name);
  if (group === "PNG" || group === "PNG-pHYs") return group === "PNG-pHYs" || ALLOWED_PNG.has(name);
  return false;
}

const exiftool = (args) =>
  execFileSync("exiftool", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });

/** Remove everything but the dates, the location and what display needs. Pixels are untouched. */
export function cleanPhotos(targets) {
  exiftool([
    "-q", "-q", "-r", "-overwrite_original",
    "-all=", "--ICC_Profile:all",
    "-tagsFromFile", "@", ...KEPT.map((t) => `-EXIF:${t}`),
    ...targets,
  ]);
}

/** Photos that carry anything else: [{ file, tags }]. Throws when there is no photo to check. */
export function findExtra(targets) {
  const photos = JSON.parse(exiftool(["-json", "-G1", "-a", "-u", "-q", "-q", "-r", ...targets]) || "[]");
  if (!photos.length) throw new Error("no photo to check");
  return photos
    .map((photo) => {
      const tags = Object.keys(photo).filter((t) => !isAllowed(t));
      const type = photo["File:FileType"];
      if (type !== "JPEG" && type !== "PNG") tags.push(`not a JPEG or PNG (${type ?? "unknown type"})`);
      return { file: photo.SourceFile, tags };
    })
    .filter((photo) => photo.tags.length);
}

/** Published photos added or changed on this branch since it left <base>. */
export function changedPhotos(base, cwd = SITE) {
  const out = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "--diff-filter=AM", "-z", `${base}...HEAD`, "--", ...PUBLISHED],
    { cwd, encoding: "utf8" },
  );
  return out.split("\0").filter(Boolean).map((file) => path.join(cwd, file));
}

function main() {
  const [option, ...rest] = process.argv.slice(2);
  const files = option === "--changed" ? (rest[0] ? changedPhotos(rest[0]) : null)
    : option === "--clean" ? rest : process.argv.slice(2);
  if (!files || (!files.length && option !== "--changed")) {
    console.error("usage: node scripts/photo-metadata.mjs [--clean] <file>... | --changed <git ref>");
    process.exitCode = 2;
    return;
  }
  if (!files.length) {
    console.log("No photo added or changed.");
    return;
  }
  if (option === "--clean") cleanPhotos(files);
  const extra = findExtra(files);
  for (const { file, tags } of extra) console.error(`${path.relative(process.cwd(), file)}: ${tags.join(", ")}`);
  if (extra.length) {
    console.error(`${extra.length} photo(s) carry more than dates and location. Fix: npm run photo-metadata -- --clean <file>`);
    process.exitCode = 1;
  } else {
    console.log("Checked: only dates and location.");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
