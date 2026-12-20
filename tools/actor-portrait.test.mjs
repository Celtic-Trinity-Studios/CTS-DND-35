import assert from "node:assert/strict";
import {
  DEFAULT_ACTOR_PORTRAIT,
  buildPortraitActorUpdate,
  isAllowedPortraitFile,
  isDefaultPortraitPath,
  normalizeImagePath,
  portraitExtensionForMime,
  portraitFolderParts,
  shouldReplaceTokenTexture,
  slugifyPortraitFilename,
  userCanBrowseFiles,
  userCanUploadFiles,
  userOwnsActor,
} from "../module/helpers/actor-portrait.mjs";

assert.equal(normalizeImagePath(" worlds\\id\\art.png "), "worlds/id/art.png");
assert.equal(isDefaultPortraitPath(""), true);
assert.equal(isDefaultPortraitPath(DEFAULT_ACTOR_PORTRAIT), true);
assert.equal(isDefaultPortraitPath("systems/foo/mystery-man.svg"), true);
assert.equal(isDefaultPortraitPath("worlds/id/hero.webp"), false);

assert.equal(
  shouldReplaceTokenTexture("icons/svg/mystery-man.svg", {
    previousPortrait: "worlds/id/old.webp",
    previousTokenSrc: "worlds/id/token.webp",
  }),
  true,
);
assert.equal(
  shouldReplaceTokenTexture("worlds/id/old.webp", {
    previousPortrait: "worlds/id/old.webp",
    previousTokenSrc: "worlds/id/token.webp",
  }),
  true,
);
assert.equal(
  shouldReplaceTokenTexture("worlds/id/token.webp", {
    previousPortrait: "worlds/id/old.webp",
    previousTokenSrc: "worlds/id/token.webp",
  }),
  true,
);
assert.equal(
  shouldReplaceTokenTexture("worlds/id/custom-token.webp", {
    previousPortrait: "worlds/id/old.webp",
    previousTokenSrc: "worlds/id/token.webp",
  }),
  false,
);

assert.deepEqual(buildPortraitActorUpdate("worlds/id/hero.webp"), {
  img: "worlds/id/hero.webp",
  "prototypeToken.texture.src": "worlds/id/hero.webp",
});

assert.equal(slugifyPortraitFilename("Aelar Windrunner!"), "aelar-windrunner");
assert.equal(slugifyPortraitFilename(""), "character");
assert.deepEqual(portraitFolderParts("cts-world"), ["worlds", "cts-world", "assets", "portraits"]);
assert.deepEqual(portraitFolderParts(""), ["assets", "portraits"]);

assert.equal(portraitExtensionForMime("image/jpeg"), "jpg");
assert.equal(portraitExtensionForMime("", "Hero.PNG"), "png");
assert.equal(portraitExtensionForMime("image/svg+xml", "icon.svg"), "");

assert.equal(isAllowedPortraitFile({ type: "image/png", name: "a.png", size: 1200 }), true);
assert.equal(isAllowedPortraitFile({ type: "image/svg+xml", name: "a.svg", size: 1200 }), false);
assert.equal(isAllowedPortraitFile({ type: "image/png", name: "a.png", size: 9 * 1024 * 1024 }), false);

assert.equal(userCanBrowseFiles({ isGM: true }), true);
assert.equal(userCanBrowseFiles({ isGM: false, can: (key) => key === "FILES_BROWSE" }), true);
assert.equal(userCanBrowseFiles({ isGM: false, can: () => false }), false);
assert.equal(userCanUploadFiles({ isGM: false, can: (key) => key === "FILES_UPLOAD" }), true);
assert.equal(userCanUploadFiles({ isGM: false, can: () => false }), false);

const ownerActor = {
  isOwner: true,
  testUserPermission: (_user, level) => level === 3,
};
assert.equal(userOwnsActor({ isGM: false }, ownerActor), true);
assert.equal(userOwnsActor({ isGM: true }, { testUserPermission: () => false }), true);
assert.equal(
  userOwnsActor({ isGM: false }, { isOwner: false, testUserPermission: () => false }),
  false,
);
