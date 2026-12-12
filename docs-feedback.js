(() => {
  const endpoint = "https://app.mountmonitor.com/api/docs-feedback";
  const session = new Map();

  function getResponse(page) {
    if (!session.has(page)) {
      const key = `mm-docs-feedback:${page}`;
      let saved;
      try {
        saved = JSON.parse(sessionStorage.getItem(key));
      } catch {
        // Feedback still works when browser storage is unavailable.
      }
      session.set(page, saved?.id ? saved : { id: crypto.randomUUID() });
    }
    return session.get(page);
  }

  function rememberResponse(page, response) {
    try {
      sessionStorage.setItem(`mm-docs-feedback:${page}`, JSON.stringify(response));
    } catch {
      // The in-memory response still prevents a duplicate vote during navigation.
    }
  }

  function mountFeedback() {
    const page = window.location.pathname.replace(/\/$/, "") || "/";
    const existing = document.getElementById("mm-docs-feedback");
    if (existing?.dataset.page === page) return;
    existing?.remove();
    const article = document.getElementById("content") ||
      document.querySelector('[data-layout-item="article"]');
    if (!article) return;
    const footer = document.querySelector('[data-layout-item="page-footer"]');

    const response = getResponse(page);
    const panel = document.createElement("section");
    panel.id = "mm-docs-feedback";
    panel.dataset.page = page;
    panel.setAttribute("aria-label", "Page feedback");
    panel.innerHTML = `
      <div class="mm-feedback-rating" role="group" aria-labelledby="mm-feedback-question">
        <p id="mm-feedback-question">Was this page helpful?</p>
        <button type="button" data-vote="yes">Yes</button>
        <button type="button" data-vote="no">No</button>
      </div>
      <form class="mm-feedback-comment" hidden>
        <label for="mm-feedback-comment">What was missing? <span>(optional)</span></label>
        <textarea id="mm-feedback-comment" maxlength="1000" rows="3"></textarea>
        <button type="submit">Send feedback</button>
      </form>
      <p class="mm-feedback-status" role="status" aria-live="polite" tabindex="-1"></p>`;

    const rating = panel.querySelector(".mm-feedback-rating");
    const voteButtons = [...rating.querySelectorAll("button")];
    const form = panel.querySelector("form");
    const commentBox = form.querySelector("textarea");
    const sendComment = form.querySelector("button");
    const status = panel.querySelector(".mm-feedback-status");
    const controls = [...panel.querySelectorAll("button, textarea")];
    let submitting = false;

    function update() {
      rating.hidden = typeof response.helpful === "boolean";
      form.hidden = response.helpful !== false || response.commentSaved === true;
      if (rating.hidden) status.textContent = "Thanks for your feedback.";
    }

    function updateControls() {
      controls.forEach((control) => { control.disabled = submitting; });
      if (submitting) return;
      for (const button of voteButtons) {
        button.disabled = typeof response.pendingVote === "boolean" &&
          response.pendingVote !== (button.dataset.vote === "yes");
      }
      sendComment.disabled = !commentBox.value.trim();
    }

    async function submit(helpful, comment = "") {
      if (submitting) return;
      submitting = true;
      updateControls();
      status.textContent = "Saving…";
      response.pendingVote = helpful;
      rememberResponse(page, response);

      try {
        const result = await fetch(endpoint, {
          method: "POST",
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: response.id, page, helpful, comment }),
          signal: AbortSignal.timeout(15000),
        });
        if (result.status === 429) {
          status.textContent = "Too many responses. Please try again later.";
          return;
        }
        if (!result.ok) throw new Error("Feedback request failed");

        response.helpful = helpful;
        response.commentSaved = Boolean(comment);
        delete response.pendingVote;
        rememberResponse(page, response);
        update();
        if (form.hidden) status.focus();
      } catch {
        status.textContent = "Couldn’t save your feedback. Please try again.";
      } finally {
        submitting = false;
        updateControls();
      }
    }

    for (const button of voteButtons) {
      button.addEventListener("click", async () => {
        await submit(button.dataset.vote === "yes");
        if (!form.hidden) commentBox.focus();
      });
    }
    commentBox.addEventListener("input", () => {
      sendComment.disabled = !commentBox.value.trim();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const comment = commentBox.value.trim();
      if (comment) submit(false, comment);
    });

    updateControls();
    update();
    if (footer) footer.prepend(panel);
    else article.after(panel);
  }

  mountFeedback();
  window.addEventListener("mintlify:navigate", mountFeedback);

  // Older Mintlify previews replace the whole article layout without dispatching the event.
  const legacyContent = document.getElementById("content-container");
  if (legacyContent && !document.querySelector('[data-layout-item="article"]')) {
    new MutationObserver(mountFeedback).observe(document.body, {
      childList: true,
      subtree: true,
    });
  }
})();
