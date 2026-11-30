(() => {
  "use strict";

  const panel = document.querySelector("#hologram");
  const stage = document.querySelector("#holo-stage");
  const frame = document.querySelector("#holo-frame");
  const timestamp = document.querySelector("#holo-timestamp");
  const title = document.querySelector("#holo-title");
  const state = document.querySelector("#holo-state");
  const slider = document.querySelector("#holo-time");
  const previous = document.querySelector("#holo-prev");
  const next = document.querySelector("#holo-next");
  const position = document.querySelector("#holo-position");
  const motionAllowed = matchMedia("(prefers-reduced-motion: no-preference)");
  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich",
  });
  const consentLabels = { ready: "Ready", pending: "Pending", blocked: "Blocked" };
  const chartStart = Date.UTC(2000, 0, 1);
  let sequence = [];
  let activeId;
  let activeIndex = 0;
  let lastPreviewId;

  function sequenceTime(photo) {
    if (photo.time) {
      const [hours, minutes] = photo.time.split(":").map(Number);
      return chartStart + (hours * 60 + minutes) * 60_000;
    }
    return Date.parse(photo.addedAt) || Infinity;
  }

  function displayTime(photo) {
    if (photo.time) return "Sample event · " + photo.time;
    const time = Date.parse(photo.addedAt);
    return Number.isFinite(time) ? "Added " + dateFormat.format(time) : "Earlier import · time unavailable";
  }

  function render() {
    if (!panel.open) return;
    const index = sequence.findIndex((photo) => photo.id === activeId);
    activeIndex = Math.max(0, index);
    const photo = sequence[activeIndex];
    slider.max = String(Math.max(0, sequence.length - 1));
    slider.value = String(activeIndex);
    slider.disabled = sequence.length < 2;
    previous.disabled = activeIndex === 0;
    next.disabled = activeIndex === sequence.length - 1 || !photo;
    if (!photo) {
      timestamp.textContent = "";
      title.textContent = "No photos in the timeline";
      state.textContent = "";
      state.hidden = true;
      position.textContent = "";
      frame.replaceChildren();
      lastPreviewId = undefined;
      slider.removeAttribute("aria-valuetext");
      return;
    }

    const time = displayTime(photo);
    const consent = photo.release ? "Release recorded" : consentLabels[photo.status];
    title.textContent = photo.title;
    timestamp.textContent = time;
    state.textContent = consent;
    state.dataset.status = photo.status;
    state.hidden = false;
    stage.dataset.status = photo.status;
    position.textContent = (activeIndex + 1) + " of " + sequence.length + " photos";
    slider.setAttribute("aria-valuetext", time + ", " + photo.title + ", " + consent);
    stage.style.setProperty("--holo-angle", [-11, 0, 10, -4][activeIndex % 4] + "deg");
    if (lastPreviewId !== photo.id) {
      frame.className = photo.preview ? "holo-photo thumb" : "holo-photo thumb shot-" + photo.id + " tone-" + photo.tone;
      frame.replaceChildren();
      if (photo.preview) {
        const image = document.createElement("img");
        image.src = photo.preview;
        image.alt = "";
        frame.append(image);
      }
      lastPreviewId = photo.id;
    }
  }

  function select(index) {
    const photo = sequence[index];
    if (photo) {
      document.dispatchEvent(new CustomEvent("nachtfreigabe:timeline-select", { detail: photo.id }));
    }
  }

  document.addEventListener("nachtfreigabe:timeline", (event) => {
    sequence = [...event.detail.photos].sort((a, b) => sequenceTime(a) - sequenceTime(b));
    activeId = event.detail.selectedId;
    render();
  });
  panel.addEventListener("toggle", render);
  slider.addEventListener("input", () => select(Number(slider.value)));
  previous.addEventListener("click", () => select(activeIndex - 1));
  next.addEventListener("click", () => select(activeIndex + 1));
  stage.addEventListener("pointermove", (event) => {
    if (!motionAllowed.matches || event.pointerType === "touch") return;
    const bounds = stage.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    stage.style.setProperty("--holo-pointer-x", (-y * 13).toFixed(1) + "deg");
    stage.style.setProperty("--holo-pointer-y", (x * 18).toFixed(1) + "deg");
  });
  stage.addEventListener("pointerleave", () => {
    stage.style.removeProperty("--holo-pointer-x");
    stage.style.removeProperty("--holo-pointer-y");
  });
})();
