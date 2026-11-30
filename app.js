"use strict";

const decisions = [
  ["pending", "Pending"],
  ["yes", "Consent given"],
  ["no", "Declined"],
];
const validDecisions = new Set(decisions.map(([value]) => value));
const labels = { ready: "Ready", pending: "Pending", blocked: "Blocked" };
const statusHelp = {
  ready: "Everyone listed has given consent. You can record the release for the club website.",
  pending: "At least one person's consent is still pending. Release is locked.",
  blocked: "At least one person has declined. Release is locked.",
};
const demoPhotos = [
  { id: "start", title: "Before the start", time: "18:30", tone: "violet", people: ["Mira Winter", "Levin Bach", "Nora Frei"], decisions: ["yes", "pending", "yes"] },
  { id: "ziel", title: "Finish-line arch", time: "19:05", tone: "amber", people: ["Alina Graf", "Silas Kern"], decisions: ["yes", "yes"] },
  { id: "staffel", title: "Relay team", time: "19:15", tone: "teal", people: ["Sam Berger", "Noa Meier", "Kim Wolf"], decisions: ["yes", "no", "pending"] },
  { id: "abend", title: "After the race", time: "19:40", tone: "violet", people: ["Mira Winter", "Silas Kern"], decisions: ["pending", "pending"] },
];
const maxPhotoBytes = 12 * 1024 * 1024;
const maxPhotoPixels = 32_000_000;
const maxSide = 8192;
const legacyStorageKey = "nachtfreigabe-demo-v1";
const storageName = "nachtfreigabe-photos";
const storeName = "photos";
const urls = new Map();
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" });
const fileSizeFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });

const list = document.querySelector("#photo-list");
const filters = document.querySelector("#filter");
const details = document.querySelector("#details");
const count = document.querySelector("#photo-count");
const totals = {
  ready: document.querySelector("#num-ready"),
  pending: document.querySelector("#num-pending"),
  blocked: document.querySelector("#num-blocked"),
};
const addPhoto = document.querySelector("#add-photo");
const photoDialog = document.querySelector("#photo-dialog");
const photoForm = document.querySelector("#photo-form");
const photoFile = document.querySelector("#photo-file");
const photoTitle = document.querySelector("#photo-title");
const photoPeople = document.querySelector("#photo-people");
const photoError = document.querySelector("#photo-error");
const submitPhoto = photoForm.querySelector('button[type="submit"]');

let photos = demoPhotos.map((photo) => withSavedConsent(photo, readLegacy(photo.id)));
let selectedId = photos[0].id;
let filter = "all";
let database;
let initialized = false;
let changing = false;
let importing = false;
let feedback = "";

// Kiro CLI contributed the original decision and release functions.
function photoStatus(choices) {
  if (!Array.isArray(choices) || choices.some((choice) => !validDecisions.has(choice) || choice === "no")) {
    return "blocked";
  }
  if (choices.length === 0 || choices.includes("pending")) return "pending";
  return "ready";
}

function consentStatus(photo) {
  if (photo.people.length !== photo.decisions.length) return "blocked";
  return photoStatus(photo.decisions);
}

function recordRelease(photo, timestamp) {
  if (photoStatus(photo.decisions) !== "ready" || (photo.people && consentStatus(photo) !== "ready")) {
    throw new Error("Release requires consent from everyone listed.");
  }
  if (typeof timestamp !== "string" || !Number.isFinite(Date.parse(timestamp))) throw new Error("Invalid release time.");
  if (photo.release) return photo;
  return { ...photo, release: timestamp };
}

function changeDecision(photo, index, decision) {
  if (!validDecisions.has(decision) || !Number.isInteger(index) || index < 0 || index >= photo.decisions.length) {
    throw new Error("Invalid consent decision.");
  }
  if (photo.decisions[index] === decision) return photo;
  const choices = [...photo.decisions];
  choices[index] = decision;
  const updated = { ...photo, decisions: choices };
  delete updated.release;
  return updated;
}

function withSavedConsent(photo, saved) {
  const choices = saved?.decisions;
  if (!Array.isArray(choices) || choices.length !== photo.people.length || choices.some((value) => !validDecisions.has(value))) {
    return photo;
  }
  const release = photoStatus(choices) === "ready" && typeof saved.release === "string" && Number.isFinite(Date.parse(saved.release))
    ? saved.release
    : undefined;
  return { ...photo, decisions: choices, release };
}

function readLegacy(id) {
  try {
    return JSON.parse(localStorage.getItem(legacyStorageKey))?.[id];
  } catch {
    return undefined;
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(storageName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Photo storage is busy in another tab."));
  });
}

function storedTransaction(operation) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    let result;
    let failure;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("Photo storage is unavailable."));
    operation(
      transaction.objectStore(storeName),
      (value) => { result = value; },
      (error) => { failure = error; transaction.abort(); }
    );
  });
}

function loadStoredPhotos() {
  return storedTransaction((store, setResult) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const records = new Map(request.result.map((photo) => [photo.id, photo]));
      const seeded = photos.map((photo) => {
        if (records.has(photo.id)) return withSavedConsent(photo, records.get(photo.id));
        store.put(photo);
        return photo;
      });
      const userPhotos = request.result.filter((photo) => photo.blob instanceof Blob);
      setResult([...seeded, ...userPhotos]);
    };
  });
}

async function updatePhoto(id, change) {
  if (!database) {
    const edited = change(photos.find((photo) => photo.id === id));
    photos = photos.map((photo) => photo.id === id ? edited : photo);
    return;
  }
  const edited = await storedTransaction((store, setResult, fail) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (!request.result) throw new Error("This photo was removed in another tab. Reload to refresh the list.");
        const updated = change(request.result);
        store.put(updated);
        setResult(updated);
      } catch (error) {
        fail(error);
      }
    };
  });
  photos = photos.map((photo) => photo.id === id ? edited : photo);
}

function escapeText(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

function thumbnail(photo, enlarged = false) {
  const frameClass = enlarged ? "thumb detail-thumb" : "thumb";
  if (!photo.blob) {
    return '<span class="' + frameClass + " tone-" + photo.tone + " shot-" + photo.id + '" aria-hidden="true">' +
      '<span class="photo-label shot-time">' + photo.time + "</span></span>";
  }
  return '<span class="' + frameClass + '"><img src="' + escapeText(photoPreviewUrl(photo)) +
    '" alt="' + (enlarged ? escapeText(photo.title) : "") + '"></span>';
}

function photoPreviewUrl(photo) {
  if (!photo.blob) return "";
  if (!urls.has(photo.id)) urls.set(photo.id, URL.createObjectURL(photo.blob));
  return urls.get(photo.id);
}

function qualitySummary(photo) {
  if (!photo.blob) return '<p class="image-info">Sample entry</p>';
  const limited = Math.min(photo.width, photo.height) < 600;
  const unit = photo.blob.size < 1024 * 1024 ? "KB" : "MB";
  const fileSize = fileSizeFormat.format(photo.blob.size / (unit === "KB" ? 1024 : 1024 * 1024));
  return '<p class="image-info">' + photo.format + " · " + photo.width + " × " + photo.height +
    " px · " + fileSize + " " + unit + '</p><p class="quality-hint' + (limited ? " quality-warning" : "") + '">' +
    (limited ? "Small image. Inspect it at full size when reviewing who is visible." : "Image decoded successfully.") +
    '</p><a class="full-photo" href="' + escapeText(urls.get(photo.id)) + '" target="_blank" rel="noopener">Open full-size photo</a>';
}

function render() {
  const counts = { ready: 0, pending: 0, blocked: 0 };
  for (const photo of photos) counts[consentStatus(photo)]++;
  for (const [status, output] of Object.entries(totals)) output.textContent = counts[status];
  const visible = photos.filter((photo) => filter === "all" || consentStatus(photo) === filter);
  count.textContent = visible.length + " of " + photos.length + " photos";
  for (const button of filters.querySelectorAll("[data-filter]")) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
  }
  if (!visible.some((photo) => photo.id === selectedId)) selectedId = visible[0]?.id;
  document.dispatchEvent(new CustomEvent("nachtfreigabe:timeline", { detail: {
    selectedId,
    photos: photos.map((photo) => ({
      id: photo.id, title: photo.title, time: photo.time, addedAt: photo.addedAt,
      tone: photo.tone, preview: photoPreviewUrl(photo), status: consentStatus(photo), release: photo.release,
    })),
  } }));
  list.innerHTML = visible.length ? visible.map((photo) => {
    const status = consentStatus(photo);
    const selected = photo.id === selectedId;
    return '<article class="photo-card' + (selected ? " is-selected" : "") + '" data-status="' + status + '">' +
      '<button class="photo-select" type="button" data-photo="' + escapeText(photo.id) + '" aria-controls="details" aria-pressed="' + selected + '">' +
      thumbnail(photo) +
      '<span class="photo-title">' + escapeText(photo.title) + "</span>" +
      '<span class="photo-meta">' + photo.people.length + (photo.people.length === 1 ? " person listed" : " people listed") + "</span>" +
      '<span class="status" data-status="' + status + '">' + (photo.release ? "Release recorded" : labels[status]) + "</span></button></article>";
  }).join("") : '<p class="empty-state">No photos match this filter.</p>';

  addPhoto.disabled = !initialized || changing;
  const photo = photos.find((entry) => entry.id === selectedId);
  if (!photo) {
    details.innerHTML = '<h2 class="details-title">Consent review</h2><p class="details-copy" role="status">' +
      escapeText(feedback || "Choose a filter with photos to review.") + "</p>";
    return;
  }

  const status = consentStatus(photo);
  const controlsDisabled = !initialized || changing;
  const people = photo.people.map((name, index) => '<label class="person"><span>' + escapeText(name) + '</span><select data-person="' +
    index + '"' + (controlsDisabled ? " disabled" : "") + ">" + decisions.map(([value, label]) =>
      '<option value="' + value + '"' + (value === photo.decisions[index] ? " selected" : "") + ">" + label + "</option>"
    ).join("") + "</select></label>").join("");
  const statusMessage = photo.release ? "Release recorded on " + dateFormat.format(new Date(photo.release)) + "." : statusHelp[status];
  const persistenceHelp = initialized && !database ? " Photo storage is unavailable. Changes last for this session." : "";
  details.innerHTML = '<p class="details-eyebrow">Consent review</p><h2 class="details-title">' + escapeText(photo.title) + "</h2>" +
    (photo.blob ? thumbnail(photo, true) : "") + qualitySummary(photo) +
    '<p class="details-copy">Intended use · Club website</p><div class="person-list">' + people + "</div>" +
    '<p class="form-hint" role="status" tabindex="-1">' + escapeText((feedback || statusMessage) + persistenceHelp) + "</p>" +
    '<button type="button" id="record-release"' + (status !== "ready" || photo.release || controlsDisabled ? " disabled" : "") +
    ">" + (photo.release ? "Release recorded" : "Record release") + "</button>" +
    (photo.blob ? '<button type="button" id="remove-photo"' + (controlsDisabled ? " disabled" : "") + ">Remove from browser</button>" : "");
}

function rasterFormat(bytes) {
  const textAt = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)) return ["PNG", "image/png"];
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ["JPEG", "image/jpeg"];
  if (textAt(0, 4) === "RIFF" && textAt(8, 4) === "WEBP") return ["WebP", "image/webp"];
  if (["GIF87a", "GIF89a"].includes(textAt(0, 6))) return ["GIF", "image/gif"];
  if (textAt(4, 4) === "ftyp" && /^(?:avif|avis)$/.test(textAt(8, 4))) return ["AVIF", "image/avif"];
  return undefined;
}

async function readRaster(file) {
  if (!file?.size) throw new Error("Choose a photo with image data.");
  if (file.size > maxPhotoBytes) throw new Error("Choose a photo smaller than 12 MB.");
  const format = rasterFormat(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
  if (!format) throw new Error("Choose a JPEG, PNG, WebP, GIF or AVIF photo.");
  const blob = file.slice(0, file.size, format[1]);
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("The browser could not open this photo."));
      image.src = url;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error("The photo has no visible pixels.");
    if (width > maxSide || height > maxSide || width * height > maxPhotoPixels) {
      throw new Error("Choose a photo up to 8192 pixels per side and 32 megapixels.");
    }
    return { blob, width, height, format: format[0] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function readPeople(value) {
  const people = value.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
  if (!people.length) throw new Error("List each person visible in the photo.");
  if (people.length > 32 || people.some((name) => name.length > 80)) {
    throw new Error("List up to 32 people and use up to 80 characters per name.");
  }
  return people;
}

async function applyChange(operation, focus) {
  if (changing || !initialized) return;
  changing = true;
  feedback = "";
  try {
    await operation();
  } catch (error) {
    feedback = error.message || "This change could not be saved.";
  } finally {
    changing = false;
    render();
    focus?.();
  }
}

filters.addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button || changing) return;
  filter = button.dataset.filter;
  feedback = "";
  render();
});

list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-photo]");
  if (!button || changing) return;
  selectedId = button.dataset.photo;
  feedback = "";
  render();
  list.querySelector('[aria-pressed="true"]')?.focus();
});

document.addEventListener("nachtfreigabe:timeline-select", (event) => {
  const id = event.detail;
  const photo = photos.find((entry) => entry.id === id);
  if (changing || id === selectedId || !photo) return;
  selectedId = id;
  if (filter !== "all" && filter !== consentStatus(photo)) filter = "all";
  feedback = "";
  render();
});

details.addEventListener("change", (event) => {
  const control = event.target.closest("[data-person]");
  if (!control || changing) return;
  const id = selectedId;
  const index = Number(control.dataset.person);
  const choice = control.value;
  void applyChange(() => updatePhoto(id, (photo) => changeDecision(photo, index, choice)), () => {
    if (selectedId === id) details.querySelector('[data-person="' + index + '"]')?.focus();
    else filters.querySelector('[aria-pressed="true"]')?.focus();
  });
});

details.addEventListener("click", (event) => {
  const button = event.target.closest("#record-release, #remove-photo");
  if (!button || button.disabled || changing) return;
  const id = selectedId;
  if (button.id === "record-release") {
    void applyChange(
      () => updatePhoto(id, (photo) => recordRelease(photo, new Date().toISOString())),
      () => details.querySelector('[role="status"]')?.focus()
    );
    return;
  }
  void applyChange(async () => {
    const photo = photos.find((entry) => entry.id === id);
    if (!photo?.blob) return;
    if (database) await storedTransaction((store) => store.delete(id));
    photos = photos.filter((entry) => entry.id !== id);
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
    feedback = "The photo was removed from this browser.";
  }, () => details.querySelector('[role="status"]')?.focus());
});

addPhoto.addEventListener("click", () => {
  photoForm.reset();
  photoError.textContent = "";
  photoDialog.showModal();
});

document.querySelector("#cancel-photo").addEventListener("click", () => {
  if (!importing) photoDialog.close();
});

photoDialog.addEventListener("cancel", (event) => {
  if (importing) event.preventDefault();
});

photoForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (importing || !initialized) return;
  importing = true;
  submitPhoto.disabled = true;
  photoError.textContent = "";
  try {
    const file = photoFile.files[0];
    const people = readPeople(photoPeople.value);
    const image = await readRaster(file);
    const title = (photoTitle.value.trim() || file.name.replace(/\.[^.]+$/, "") || "Club photo").slice(0, 100);
    const id = "photo-" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const photo = { id, title, people, decisions: people.map(() => "pending"), addedAt: new Date().toISOString(), ...image };
    if (database) await storedTransaction((store) => store.add(photo));
    photos = [...photos, photo];
    filter = "all";
    selectedId = id;
    feedback = "Photo added. Consent is pending for everyone listed.";
    photoDialog.close();
    render();
    details.querySelector('[role="status"]')?.focus();
  } catch (error) {
    photoError.textContent = error.message || "This photo could not be added.";
  } finally {
    importing = false;
    submitPhoto.disabled = false;
  }
});

render();
void (async () => {
  try {
    database = await openDatabase();
    photos = await loadStoredPhotos();
  } catch {
    database?.close();
    database = undefined;
  } finally {
    initialized = true;
    render();
  }
})();
