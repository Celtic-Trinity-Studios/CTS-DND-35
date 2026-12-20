/**
 * Character portrait and token image upload.
 * Players can pick a local image for an owned actor even when Foundry's
 * default FILES_UPLOAD permission is GM/Assistant only. Uploads that the
 * player cannot perform are completed by the active GM.
 */

import { actorForPersist } from "../utils/persist-actor.mjs";

const SYSTEM_ID = "cts-dnd-35";
const SOCKET_NAME = `system.${SYSTEM_ID}`;
const SOCKET_TIMEOUT_MS = 30000;
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 2.5 * 1024 * 1024;
const MAX_IMAGE_DIM = 1024;
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const ALLOWED_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

export const DEFAULT_ACTOR_PORTRAIT = "icons/svg/mystery-man.svg";

/** @type {Map<string, (result: object) => void>} */
const pendingPortraitRequests = new Map();

let _socketsRegistered = false;

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function format(key, data, fallback) {
  try {
    const v = game.i18n?.format?.(key, data);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function filePickerImpl() {
  return foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker ?? null;
}

export function normalizeImagePath(path) {
  return String(path ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
}

export function isDefaultPortraitPath(path) {
  const normalized = normalizeImagePath(path).toLowerCase();
  if (!normalized) return true;
  return (
    normalized === DEFAULT_ACTOR_PORTRAIT ||
    normalized.endsWith("/mystery-man.svg") ||
    normalized === "icons/svg/mystery-man.svg"
  );
}

/**
 * Replace a token texture when it still matches the previous portrait,
 * the previous prototype token art, a blank path, or Foundry's default icon.
 */
export function shouldReplaceTokenTexture(tokenSrc, { previousPortrait = "", previousTokenSrc = "" } = {}) {
  const current = normalizeImagePath(tokenSrc);
  if (isDefaultPortraitPath(current)) return true;
  const prevPortrait = normalizeImagePath(previousPortrait);
  const prevToken = normalizeImagePath(previousTokenSrc);
  if (prevPortrait && current === prevPortrait) return true;
  if (prevToken && current === prevToken) return true;
  return false;
}

export function buildPortraitActorUpdate(path) {
  const img = normalizeImagePath(path);
  return {
    img,
    "prototypeToken.texture.src": img,
  };
}

export function slugifyPortraitFilename(name) {
  const slug = String(name ?? "")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40)
    .toLowerCase();
  return slug || "character";
}

export function portraitFolderParts(worldId) {
  const id = String(worldId ?? "").trim();
  return id ? ["worlds", id, "assets", "portraits"] : ["assets", "portraits"];
}

export function portraitExtensionForMime(mime, fallbackName = "") {
  const type = String(mime ?? "").toLowerCase();
  if (type === "image/webp") return "webp";
  if (type === "image/png") return "png";
  if (type === "image/jpeg" || type === "image/jpg") return "jpg";
  if (type === "image/gif") return "gif";
  const ext = String(fallbackName ?? "")
    .split(".")
    .pop()
    ?.toLowerCase();
  return ALLOWED_EXT.has(ext) ? (ext === "jpeg" ? "jpg" : ext) : "";
}

export function isAllowedPortraitFile({ type = "", name = "", size = 0 } = {}) {
  const mime = String(type ?? "").toLowerCase();
  const ext = portraitExtensionForMime(mime, name);
  if (!ext) return false;
  if (mime && mime !== "application/octet-stream" && !ALLOWED_MIME.has(mime) && mime !== "image/jpg") {
    return false;
  }
  const bytes = Number(size) || 0;
  if (bytes > MAX_SOURCE_BYTES) return false;
  return true;
}

export function userCanBrowseFiles(user = globalThis.game?.user) {
  try {
    if (typeof user?.can === "function") return Boolean(user.can("FILES_BROWSE"));
  } catch {
    /* ignore */
  }
  return Boolean(user?.isGM);
}

export function userCanUploadFiles(user = globalThis.game?.user) {
  try {
    if (typeof user?.can === "function") return Boolean(user.can("FILES_UPLOAD"));
  } catch {
    /* ignore */
  }
  return Boolean(user?.isGM);
}

export function userOwnsActor(user, actor) {
  if (!user || !actor) return false;
  if (user.isGM) return true;
  try {
    if (typeof actor.testUserPermission === "function") {
      const owner = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
      return Boolean(actor.testUserPermission(user, owner));
    }
  } catch {
    /* ignore */
  }
  return Boolean(actor.isOwner);
}

function collectActorTokens(actor) {
  const tokens = [];
  if (!actor) return tokens;
  const actorId = actor.isToken ? (actor.token?.actorId ?? actor.id) : actor.id;
  if (actor.isToken && actor.token) tokens.push(actor.token);
  if (!actorId) return tokens;
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) {
      if (token.actorId === actorId && !tokens.includes(token)) tokens.push(token);
    }
  }
  return tokens;
}

/**
 * For existing worlds, copy a custom actor portrait onto default token art.
 * Custom token images that already differ from the default are left alone.
 */
export async function syncDefaultTokenPortraitsForExistingWorld() {
  if (!game.user?.isGM) return 0;
  let updated = 0;
  for (const actor of game.actors ?? []) {
    if (actor.type !== "character" && actor.type !== "npc") continue;
    const portrait = normalizeImagePath(actor.img);
    if (!portrait || isDefaultPortraitPath(portrait)) continue;
    const protoSrc = normalizeImagePath(actor.prototypeToken?.texture?.src);
    const patch = {};
    if (isDefaultPortraitPath(protoSrc)) patch["prototypeToken.texture.src"] = portrait;
    if (Object.keys(patch).length) {
      try {
        await actor.update(patch);
        updated += 1;
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not sync prototype token portrait.", err);
      }
    }
    for (const token of collectActorTokens(actor)) {
      if (!isDefaultPortraitPath(token?.texture?.src)) continue;
      try {
        await token.update({ "texture.src": portrait });
        updated += 1;
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not sync placed token portrait.", err);
      }
    }
  }
  return updated;
}

async function ensurePortraitFolders() {
  const FilePickerImpl = filePickerImpl();
  if (!FilePickerImpl || typeof FilePickerImpl.createDirectory !== "function") {
    throw new Error("FilePicker directory API is unavailable.");
  }
  const parts = portraitFolderParts(game.world?.id);
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    try {
      await FilePickerImpl.createDirectory("data", current);
    } catch {
      /* directory likely already exists */
    }
  }
  return current;
}

export async function ensurePortraitUploadFolders() {
  if (!game.user?.isGM) return "";
  try {
    return await ensurePortraitFolders();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to prepare portrait upload folders.", err);
    return "";
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function loadImageElement(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    const loaded = new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not read that image."));
    });
    img.src = url;
    await loaded;
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function preparePortraitUpload(file) {
  if (!file || !isAllowedPortraitFile(file)) {
    throw new Error(localize("CTSDND35.Portrait.InvalidFile", "Choose a PNG, JPEG, WebP, or GIF image under 8 MB."));
  }

  const img = await loadImageElement(file);
  const srcW = Math.max(1, Number(img.naturalWidth) || Number(img.width) || 1);
  const srcH = Math.max(1, Number(img.naturalHeight) || Number(img.height) || 1);
  const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(localize("CTSDND35.Portrait.InvalidFile", "Choose a PNG, JPEG, WebP, or GIF image under 8 MB."));
  ctx.drawImage(img, 0, 0, outW, outH);

  let blob = await canvasToBlob(canvas, "image/webp", 0.9);
  let ext = "webp";
  let mime = "image/webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await canvasToBlob(canvas, "image/png");
    ext = "png";
    mime = "image/png";
  }
  if (!blob) {
    blob = file;
    ext = portraitExtensionForMime(file.type, file.name) || "png";
    mime = file.type || "image/png";
  }
  if ((blob.size || 0) > MAX_UPLOAD_BYTES) {
    throw new Error(localize("CTSDND35.Portrait.TooLarge", "That image is still too large after resizing. Try a smaller picture."));
  }
  return { blob, ext, mime };
}

async function blobToBase64(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const raw = String(base64 ?? "").replace(/^data:[^;]+;base64,/, "");
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function uploadPortraitBlobLocally(blob, { actorId, actorName, ext, mime }) {
  const FilePickerImpl = filePickerImpl();
  if (!FilePickerImpl || typeof FilePickerImpl.upload !== "function") {
    throw new Error("FilePicker upload API is unavailable.");
  }
  const folder = await ensurePortraitFolders();
  const stamp = Date.now().toString(36);
  const slug = slugifyPortraitFilename(actorName);
  const idPart = String(actorId ?? "actor").slice(0, 16);
  const filename = `${slug}-${idPart}-${stamp}.${ext}`;
  const file = new File([blob], filename, { type: mime || `image/${ext}` });
  const response = await FilePickerImpl.upload("data", folder, file, {}, { notify: false });
  const path = response?.path || `${folder}/${filename}`;
  if (!path) throw new Error(localize("CTSDND35.Portrait.UploadFailed", "Could not upload that character image."));
  return path;
}

function requestGmPortrait(payload) {
  const activeGm = game.users?.activeGM ?? null;
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "CTSDND35.Portrait.ErrorNoGm" });
  }
  const requestId =
    foundry?.utils?.randomID?.(16) ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingPortraitRequests.delete(requestId)) {
        resolve({ ok: false, error: "CTSDND35.Portrait.ErrorTimeout" });
      }
    }, SOCKET_TIMEOUT_MS);

    pendingPortraitRequests.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });

    game.socket.emit(SOCKET_NAME, {
      ...payload,
      requestId,
      userId: game.user?.id,
      gmUserId: activeGm.id,
    });
  });
}

async function applyPortraitDocuments(actor, path, { previousPortrait, previousTokenSrc, token } = {}) {
  const persist = actorForPersist(actor) ?? actor;
  if (!persist) throw new Error(localize("CTSDND35.Portrait.ErrorGeneric", "Could not update the character image."));

  const nextPath = normalizeImagePath(path);
  const prevPortrait = previousPortrait ?? persist.img;
  const prevToken = previousTokenSrc ?? persist.prototypeToken?.texture?.src ?? "";

  if (persist.isToken && persist.token && persist.token.actorLink === false) {
    await persist.update({ img: nextPath });
    await persist.token.update({ "texture.src": nextPath });
    return nextPath;
  }

  await persist.update(buildPortraitActorUpdate(nextPath));

  const tokens = collectActorTokens(persist);
  if (token && !tokens.includes(token)) tokens.push(token);
  let tokenSyncFailed = false;
  for (const tok of tokens) {
    const currentSrc = tok?.texture?.src ?? "";
    if (!shouldReplaceTokenTexture(currentSrc, { previousPortrait: prevPortrait, previousTokenSrc: prevToken })) {
      continue;
    }
    try {
      await tok.update({ "texture.src": nextPath });
    } catch (err) {
      tokenSyncFailed = true;
      console.warn("CTS 3.5e SRD | Could not update a placed token image.", err);
    }
  }
  if (tokenSyncFailed && !game.user?.isGM) {
    throw new Error("token-sync");
  }
  return nextPath;
}

async function requestGmApplyPortrait(actor, path, extras = {}) {
  const persist = actorForPersist(actor) ?? actor;
  return requestGmPortrait({
    action: "applyActorPortrait",
    actorId: persist?.id ?? actor?.id,
    tokenId: extras.token?.id ?? actor?.token?.id ?? "",
    sceneId: extras.token?.parent?.id ?? actor?.token?.parent?.id ?? "",
    path,
    previousPortrait: extras.previousPortrait ?? persist?.img ?? "",
    previousTokenSrc: extras.previousTokenSrc ?? persist?.prototypeToken?.texture?.src ?? "",
  });
}

export async function applyActorPortrait(actor, path, options = {}) {
  const persist = actorForPersist(actor) ?? actor;
  if (!persist) {
    ui.notifications?.error(localize("CTSDND35.Portrait.ErrorGeneric", "Could not update the character image."));
    return null;
  }
  if (!userOwnsActor(game.user, persist) && !(actor?.isOwner)) {
    ui.notifications?.warn(localize("CTSDND35.Portrait.NoPermission", "You can only change the image on a character you own."));
    return null;
  }

  const previousPortrait = options.previousPortrait ?? persist.img;
  const previousTokenSrc = options.previousTokenSrc ?? persist.prototypeToken?.texture?.src ?? "";
  const token = options.token ?? actor?.token ?? null;

  try {
    return await applyPortraitDocuments(persist, path, { previousPortrait, previousTokenSrc, token });
  } catch (err) {
    if (game.user?.isGM) {
      console.error("CTS 3.5e SRD | Failed to apply portrait:", err);
      ui.notifications?.error(localize("CTSDND35.Portrait.ErrorGeneric", "Could not update the character image."));
      return null;
    }
    const result = await requestGmApplyPortrait(persist, path, { previousPortrait, previousTokenSrc, token });
    if (!result?.ok) {
      ui.notifications?.warn(portraitErrorMessage(result));
      return null;
    }
    return result.path || path;
  }
}

function portraitErrorMessage(result) {
  const key = result?.error || "CTSDND35.Portrait.ErrorGeneric";
  const fallbacks = {
    "CTSDND35.Portrait.ErrorNoGm": "An active GM is required to upload your character image right now.",
    "CTSDND35.Portrait.ErrorTimeout": "Timed out waiting for the GM to upload your character image.",
    "CTSDND35.Portrait.NoPermission": "You can only change the image on a character you own.",
    "CTSDND35.Portrait.InvalidFile": "Choose a PNG, JPEG, WebP, or GIF image under 8 MB.",
    "CTSDND35.Portrait.TooLarge": "That image is still too large after resizing. Try a smaller picture.",
    "CTSDND35.Portrait.UploadFailed": "Could not upload that character image.",
    "CTSDND35.Portrait.ErrorGeneric": "Could not update the character image.",
  };
  return localize(key, fallbacks[key] ?? fallbacks["CTSDND35.Portrait.ErrorGeneric"]);
}

async function uploadPreparedPortrait(actor, prepared) {
  const persist = actorForPersist(actor) ?? actor;
  if (game.user?.isGM || userCanUploadFiles(game.user)) {
    try {
      return await uploadPortraitBlobLocally(prepared.blob, {
        actorId: persist?.id,
        actorName: persist?.name,
        ext: prepared.ext,
        mime: prepared.mime,
      });
    } catch (err) {
      if (game.user?.isGM) throw err;
      console.warn("CTS 3.5e SRD | Local portrait upload failed; asking the GM.", err);
    }
  }

  const data = await blobToBase64(prepared.blob);
  const result = await requestGmPortrait({
    action: "uploadActorPortrait",
    actorId: persist?.id,
    actorName: persist?.name,
    ext: prepared.ext,
    mime: prepared.mime,
    data,
  });
  if (!result?.ok || !result.path) {
    throw new Error(portraitErrorMessage(result));
  }
  return result.path;
}

export async function uploadAndApplyActorPortrait(actor, file, options = {}) {
  const persist = actorForPersist(actor) ?? actor;
  if (!persist) {
    ui.notifications?.error(localize("CTSDND35.Portrait.ErrorGeneric", "Could not update the character image."));
    return null;
  }
  if (!userOwnsActor(game.user, persist) && !actor?.isOwner) {
    ui.notifications?.warn(localize("CTSDND35.Portrait.NoPermission", "You can only change the image on a character you own."));
    return null;
  }

  try {
    ui.notifications?.info(localize("CTSDND35.Portrait.Uploading", "Uploading character image…"));
    const prepared = await preparePortraitUpload(file);
    const path = await uploadPreparedPortrait(persist, prepared);
    const applied = await applyActorPortrait(persist, path, options);
    if (applied) {
      ui.notifications?.info(
        format("CTSDND35.Portrait.Updated", { name: persist.name }, `${persist.name} now uses the new character and token image.`),
      );
    }
    return applied;
  } catch (err) {
    console.error("CTS 3.5e SRD | Portrait upload failed:", err);
    ui.notifications?.error(err?.message || localize("CTSDND35.Portrait.UploadFailed", "Could not upload that character image."));
    return null;
  }
}

function pickLocalImageFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif";
    input.style.display = "none";
    const cleanup = () => {
      input.remove();
    };
    let settled = false;
    const finish = (file) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(file);
    };
    input.addEventListener("change", () => {
      finish(input.files?.[0] ?? null);
    });
    input.addEventListener("cancel", () => {
      finish(null);
    });
    window.addEventListener(
      "focus",
      () => {
        setTimeout(() => {
          if (!input.files?.length) finish(null);
        }, 400);
      },
      { once: true },
    );
    document.body.appendChild(input);
    input.click();
  });
}

function browseWorldImages(current) {
  return new Promise((resolve) => {
    const FilePickerImpl = filePickerImpl();
    if (!FilePickerImpl) {
      resolve(null);
      return;
    }
    const fp = new FilePickerImpl({
      type: "image",
      current: current || "",
      callback: (path) => resolve(path || null),
    });
    fp.render(true);
  });
}

export async function promptActorPortrait(actor, options = {}) {
  const persist = actorForPersist(actor) ?? actor;
  if (!persist) return null;
  if (!userOwnsActor(game.user, persist) && !actor?.isOwner) {
    ui.notifications?.warn(localize("CTSDND35.Portrait.NoPermission", "You can only change the image on a character you own."));
    return null;
  }

  const DialogImpl = foundry?.appv1?.api?.Dialog ?? globalThis.Dialog;
  const current = persist.img || DEFAULT_ACTOR_PORTRAIT;
  const canBrowse = userCanBrowseFiles(game.user);
  const title = localize("CTSDND35.Portrait.Title", "Character and token image");
  const hint = localize(
    "CTSDND35.Portrait.Hint",
    "Upload a picture from your computer. It becomes this character's sheet portrait and token image.",
  );

  if (!DialogImpl) {
    const file = await pickLocalImageFile();
    if (!file) return null;
    return uploadAndApplyActorPortrait(persist, file, options);
  }

  return new Promise((resolve) => {
    let settled = false;
    let actionStarted = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const dialog = new DialogImpl({
      title,
      content: `
        <div class="cts-portrait-dialog">
          <img class="cts-portrait-dialog-preview" src="${foundry.utils.escapeHTML?.(current) ?? current}" alt="" />
          <p>${hint}</p>
        </div>
      `,
      buttons: {
        upload: {
          icon: '<i class="fas fa-upload"></i>',
          label: localize("CTSDND35.Portrait.Upload", "Upload image"),
          callback: async () => {
            actionStarted = true;
            const file = await pickLocalImageFile();
            if (!file) {
              finish(null);
              return;
            }
            finish(await uploadAndApplyActorPortrait(persist, file, options));
          },
        },
        ...(canBrowse
          ? {
              browse: {
                icon: '<i class="fas fa-folder-open"></i>',
                label: localize("CTSDND35.Portrait.Browse", "Choose existing"),
                callback: async () => {
                  actionStarted = true;
                  const path = await browseWorldImages(current);
                  if (!path) {
                    finish(null);
                    return;
                  }
                  finish(await applyActorPortrait(persist, path, options));
                },
              },
            }
          : {}),
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: localize("CTSDND35.Portrait.Cancel", "Cancel"),
          callback: () => finish(null),
        },
      },
      default: "upload",
      close: () => {
        if (!actionStarted) finish(null);
      },
    });
    dialog.render(true);
  });
}

function resolveActorFromSocket(data) {
  const actorId = String(data?.actorId ?? "").trim();
  if (!actorId) return null;
  return game.actors?.get?.(actorId) ?? null;
}

function sendPortraitResponse(data, result) {
  game.socket.emit(SOCKET_NAME, {
    type: "actorPortraitResponse",
    requestId: data.requestId,
    targetUserId: data.userId,
    result,
  });
}

export function registerActorPortraitSockets() {
  if (_socketsRegistered) return;
  _socketsRegistered = true;

  game.socket?.on?.(SOCKET_NAME, async (data, senderUserId) => {
    if (!data) return;

    if (data.type === "actorPortraitResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingPortraitRequests.get(data.requestId);
      if (resolve) {
        pendingPortraitRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.action !== "uploadActorPortrait" && data.action !== "applyActorPortrait") return;
    if (!game.user?.isGM) return;

    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    if (typeof senderUserId === "string" && senderUserId && senderUserId !== data.userId) {
      sendPortraitResponse(data, { ok: false, error: "CTSDND35.Portrait.NoPermission" });
      return;
    }

    const requestingUser = data.userId ? game.users?.get?.(data.userId) : null;
    const actor = resolveActorFromSocket(data);
    if (!requestingUser || !actor || !userOwnsActor(requestingUser, actor)) {
      sendPortraitResponse(data, { ok: false, error: "CTSDND35.Portrait.NoPermission" });
      return;
    }

    try {
      if (data.action === "uploadActorPortrait") {
        const mime = String(data.mime ?? "");
        const ext = portraitExtensionForMime(mime, `file.${data.ext || ""}`);
        if (!ext || !data.data) {
          sendPortraitResponse(data, { ok: false, error: "CTSDND35.Portrait.InvalidFile" });
          return;
        }
        const bytes = base64ToBytes(data.data);
        if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) {
          sendPortraitResponse(data, { ok: false, error: "CTSDND35.Portrait.TooLarge" });
          return;
        }
        const blob = new Blob([bytes], { type: mime || `image/${ext}` });
        const path = await uploadPortraitBlobLocally(blob, {
          actorId: actor.id,
          actorName: data.actorName || actor.name,
          ext,
          mime: mime || `image/${ext}`,
        });
        sendPortraitResponse(data, { ok: true, path });
        return;
      }

      const path = normalizeImagePath(data.path);
      if (!path) {
        sendPortraitResponse(data, { ok: false, error: "CTSDND35.Portrait.ErrorGeneric" });
        return;
      }
      let token = null;
      if (data.sceneId && data.tokenId) {
        token = game.scenes?.get?.(data.sceneId)?.tokens?.get?.(data.tokenId) ?? null;
      }
      await applyPortraitDocuments(actor, path, {
        previousPortrait: data.previousPortrait,
        previousTokenSrc: data.previousTokenSrc,
        token,
      });
      sendPortraitResponse(data, { ok: true, path });
    } catch (err) {
      console.error("CTS 3.5e SRD | GM portrait socket failed:", err);
      sendPortraitResponse(data, { ok: false, error: "CTSDND35.Portrait.UploadFailed" });
    }
  });
}
