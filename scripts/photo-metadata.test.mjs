// Tests of scripts/photo-metadata.mjs: a published photo keeps its dates and location only.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { changedPhotos, cleanPhotos, findExtra, isAllowed } from "./photo-metadata.mjs";

const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/content/streetarts/images/2025-07-13-09.jpg");
const skip = spawnSync("exiftool", ["-ver"]).error && "exiftool is not installed";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "photo-metadata-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const read = (file, ...tags) => JSON.parse(execFileSync("exiftool", ["-json", "-n", ...tags, file]))[0];
/** The compressed picture: everything from the first scan of the JPEG. */
const scan = (file) => {
  const data = fs.readFileSync(file);
  return data.subarray(data.indexOf(Buffer.from([0xff, 0xda])));
};

test("allows dates, location and display tags, refuses the rest", () => {
  for (const tag of ["SourceFile", "ExifIFD:DateTimeOriginal", "GPS:GPSLatitude", "IFD0:Orientation", "ICC_Profile:ProfileDescription"])
    assert.ok(isAllowed(tag), tag);
  for (const tag of ["IFD0:Model", "IFD0:Artist", "ExifIFD:OwnerName", "ExifIFD:SerialNumber", "GPS:GPSSpeed", "GPS:GPSImgDirection", "IFD1:ThumbnailImage", "Apple:PhotoIdentifier", "XMP-mwg-rs:RegionInfo", "File:Comment", "PNG:Datecreate", "MPImage2:MPImage2", "Trailer:Unknown"])
    assert.ok(!isAllowed(tag), tag);
});

test("refuses a file that is not a photo, and an empty folder", { skip }, () => {
  const file = path.join(tmp, "text.jpg");
  fs.writeFileSync(file, "not a photo");
  assert.equal(findExtra([file]).length, 1);
  const empty = fs.mkdtempSync(path.join(tmp, "empty-"));
  assert.throws(() => findExtra([empty]), /no photo/);
});

test("only photos added or changed on the branch are checked", () => {
  const repo = fs.mkdtempSync(path.join(tmp, "repo-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });
  const dir = path.join(repo, "src/content/fonts/images");
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), data);
  fs.mkdirSync(dir, { recursive: true });
  git("init", "-q", "-b", "main");
  for (const name of ["old.jpg", "edited.jpg", "gone.jpg"]) write(name, name);
  git("add", "."); git("commit", "-q", "-m", "base");
  git("checkout", "-q", "-b", "work");
  assert.deepEqual(changedPhotos("main", repo), []);
  write("new é.jpg", "new"); write("edited.jpg", "edited again"); fs.rmSync(path.join(dir, "gone.jpg"));
  fs.writeFileSync(path.join(repo, "note.jpg"), "elsewhere");
  git("add", "."); git("commit", "-q", "-m", "work");
  assert.deepEqual(changedPhotos("main", repo).map((f) => path.basename(f)).sort(), ["edited.jpg", "new é.jpg"]);
});

test("cleaning removes owner, serial number and phone, and keeps the rest", { skip }, () => {
  const file = path.join(tmp, "photo.jpg");
  fs.copyFileSync(SOURCE, file);
  cleanPhotos([file]); // leaves a single scan in the file: no embedded preview
  execFileSync("exiftool", [
    "-q", "-overwrite_original", "-Make=Apple", "-Model=iPhone", "-Artist=Someone", "-OwnerName=Someone",
    "-SerialNumber=123", "-Comment=hello", "-XMP:Creator=Someone", "-IPTC:By-line=Someone", "-GPSSpeed=3", file,
  ]);
  const kept = ["-DateTimeOriginal", "-OffsetTimeOriginal", "-GPSLatitude", "-GPSLongitude", "-Orientation", "-ProfileDescription"];
  const before = read(file, ...kept);
  assert.ok(Object.keys(before).length === kept.length + 1, "the test photo has every kept tag");
  const picture = scan(file);
  assert.equal(findExtra([file]).length, 1);

  cleanPhotos([file]);
  assert.deepEqual(findExtra([file]), []);
  assert.deepEqual(read(file, ...kept), before);
  assert.ok(picture.equals(scan(file)), "the picture is not re-encoded");
  assert.doesNotMatch(fs.readFileSync(file, "latin1"), /Someone|iPhone|hello/);
});
