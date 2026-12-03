(function () {
  const STORAGE_KEY = 'promptLibrary.items.v1';
  const EXPORT_VERSION = 1;
  const form = document.getElementById('prompt-form');
  const titleInput = document.getElementById('prompt-title');
  const modelInput = document.getElementById('prompt-model');
  const contentInput = document.getElementById('prompt-content');
  const formError = document.getElementById('form-error');
  const storageMessage = document.getElementById('storage-message');
  const list = document.getElementById('prompts-list');
  const emptyState = document.getElementById('prompts-empty');
  const count = document.getElementById('prompt-count');
  const sortSelect = document.getElementById('sort-select');
  const minRatingSelect = document.getElementById('min-rating-select');
  const noteTemplate = document.getElementById('note-template');
  const openNotes = new Set(); // prompt ids whose notes are expanded; survives re-renders
  const cardTemplate = document.getElementById('prompt-card-template');
  const exportButton = document.getElementById('export-prompts-btn');
  const importButton = document.getElementById('import-prompts-btn');
  const importFileInput = document.getElementById('import-file-input');
  const importDialog = document.getElementById('import-dialog');
  const importOptionsForm = document.getElementById('import-options-form');
  const importSummary = document.getElementById('import-summary');
  const importConflicts = document.getElementById('import-conflicts');
  const importConflictList = document.getElementById('import-conflict-list');
  const importError = document.getElementById('import-error');
  let pendingImport = null;

  function validateModelName(modelName) {
    if (typeof modelName !== 'string' || !modelName.trim()) {
      throw new Error('Model name must be a non-empty string.');
    }
    if (modelName.length > 100) {
      throw new Error('Model name must be 100 characters or fewer.');
    }
    return modelName.trim();
  }

  function validateISODate(value, fieldName) {
    const iso8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    if (typeof value !== 'string' || !iso8601.test(value)) {
      throw new Error(`${fieldName} must be a valid ISO 8601 timestamp (YYYY-MM-DDTHH:mm:ss.sssZ).`);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime()) || date.toISOString() !== value) {
      throw new Error(`${fieldName} must be a valid ISO 8601 timestamp (YYYY-MM-DDTHH:mm:ss.sssZ).`);
    }
    return date;
  }

  function estimateTokens(text, isCode) {
    if (typeof text !== 'string') {
      throw new Error('Content must be a string to estimate tokens.');
    }
    if (typeof isCode !== 'boolean') {
      throw new Error('isCode must be a boolean.');
    }

    const trimmed = text.trim();
    const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
    const multiplier = isCode ? 1.3 : 1;
    const min = 0.75 * wordCount * multiplier;
    const max = 0.25 * text.length * multiplier;
    const confidence = max < 1000 ? 'high' : max <= 5000 ? 'medium' : 'low';
    return { min, max, confidence };
  }

  function trackModel(modelName, content) {
    const model = validateModelName(modelName);
    if (typeof content !== 'string') {
      throw new Error('Content must be a string to track model metadata.');
    }
    const timestamp = new Date().toISOString();
    return {
      model,
      createdAt: timestamp,
      updatedAt: timestamp,
      tokenEstimate: estimateTokens(content, false)
    };
  }

  function validateMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      throw new Error('Metadata must be an object.');
    }
    validateModelName(metadata.model);
    const createdAt = validateISODate(metadata.createdAt, 'createdAt');
    const updatedAt = validateISODate(metadata.updatedAt, 'updatedAt');
    if (updatedAt < createdAt) {
      throw new Error('updatedAt must be greater than or equal to createdAt.');
    }
    const estimate = metadata.tokenEstimate;
    if (!estimate || typeof estimate !== 'object' ||
        !Number.isFinite(estimate.min) || !Number.isFinite(estimate.max) ||
        !['high', 'medium', 'low'].includes(estimate.confidence)) {
      throw new Error('tokenEstimate must include numeric min and max values and a valid confidence level.');
    }
    return metadata;
  }

  function updateTimestamps(metadata) {
    validateMetadata(metadata);
    const updatedAt = new Date().toISOString();
    if (validateISODate(updatedAt, 'updatedAt') < validateISODate(metadata.createdAt, 'createdAt')) {
      throw new Error('Cannot update metadata because updatedAt would be earlier than createdAt.');
    }
    return { ...metadata, updatedAt };
  }

  window.PromptMetadata = Object.freeze({ trackModel, updateTimestamps, estimateTokens });

  function readPrompts() {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];

    const prompts = JSON.parse(stored);
    if (!Array.isArray(prompts)) {
      throw new Error('Saved prompt data is not in the expected format.');
    }

    return prompts
      .filter(prompt =>
        prompt &&
        typeof prompt.id === 'string' &&
        typeof prompt.title === 'string' &&
        typeof prompt.content === 'string'
      )
      .map(prompt => ({
        ...prompt,
        ...(prompt.metadata ? { metadata: validateMetadata(prompt.metadata) } : {}),
        // Older records have no rating; 0 means unrated.
        notes: Array.isArray(prompt.notes)
          ? prompt.notes.filter(n => n && typeof n.id === 'string' && typeof n.text === 'string')
          : [],
        rating: Number.isInteger(prompt.rating) && prompt.rating >= 1 && prompt.rating <= 5 ? prompt.rating : 0
      }));
  }

  function writePrompts(prompts) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts));
  }

  function validatePromptArray(value, sourceName) {
    if (!Array.isArray(value)) {
      throw new Error(`${sourceName} must contain a prompts array.`);
    }

    const ids = new Set();
    return value.map((prompt, index) => {
      const location = `${sourceName} prompt ${index + 1}`;
      if (!prompt || typeof prompt !== 'object' || Array.isArray(prompt)) {
        throw new Error(`${location} must be an object.`);
      }
      if (typeof prompt.id !== 'string' || !prompt.id.trim()) {
        throw new Error(`${location} must have a non-empty string ID.`);
      }
      if (ids.has(prompt.id)) {
        throw new Error(`${sourceName} contains duplicate prompt ID "${prompt.id}".`);
      }
      ids.add(prompt.id);
      if (typeof prompt.title !== 'string' || !prompt.title.trim()) {
        throw new Error(`${location} must have a non-empty title.`);
      }
      if (typeof prompt.content !== 'string' || !prompt.content.trim()) {
        throw new Error(`${location} must have non-empty prompt content.`);
      }
      if (prompt.metadata !== undefined) validateMetadata(prompt.metadata);
      if (prompt.rating !== undefined &&
          (!Number.isInteger(prompt.rating) || prompt.rating < 0 || prompt.rating > 5)) {
        throw new Error(`${location} rating must be an integer from 0 to 5.`);
      }
      if (prompt.notes !== undefined && !Array.isArray(prompt.notes)) {
        throw new Error(`${location} notes must be an array.`);
      }
      const notes = (prompt.notes || []).map((note, noteIndex) => {
        if (!note || typeof note !== 'object' || Array.isArray(note) ||
            typeof note.id !== 'string' || !note.id.trim() ||
            typeof note.text !== 'string' || !note.text.trim()) {
          throw new Error(`${location} note ${noteIndex + 1} must have a non-empty ID and text.`);
        }
        return { ...note };
      });

      return {
        ...prompt,
        rating: prompt.rating === undefined ? 0 : prompt.rating,
        notes
      };
    });
  }

  function readValidatedStoredPrompts() {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === null) return [];
    let parsed;
    try {
      parsed = JSON.parse(stored);
    } catch (error) {
      throw new Error(`Saved prompt data is not valid JSON: ${error.message}`);
    }
    return validatePromptArray(parsed, 'Saved data');
  }

  function calculateStats(prompts) {
    const ratings = prompts.map(prompt => prompt.rating).filter(rating => rating > 0);
    const modelCounts = new Map();
    prompts.forEach(prompt => {
      if (prompt.metadata) {
        const model = prompt.metadata.model.trim();
        modelCounts.set(model, (modelCounts.get(model) || 0) + 1);
      }
    });
    const mostUsedModel = Array.from(modelCounts.entries())
      .sort((a, b) => b[1] - a[1])[0];

    return {
      totalPrompts: prompts.length,
      averageRating: ratings.length
        ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length
        : null,
      mostUsedModel: mostUsedModel ? mostUsedModel[0] : null
    };
  }

  function validateImportDocument(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('The selected file must contain a JSON object.');
    }
    if (value.version !== EXPORT_VERSION) {
      throw new Error(`Unsupported export version "${value.version}". This app supports version ${EXPORT_VERSION}.`);
    }
    validateISODate(value.exportedAt, 'exportedAt');
    const prompts = validatePromptArray(value.prompts, 'Import file');
    const stats = value.stats;
    if (!stats || typeof stats !== 'object' || Array.isArray(stats) ||
        stats.totalPrompts !== prompts.length ||
        !(stats.averageRating === null ||
          (Number.isFinite(stats.averageRating) && stats.averageRating >= 0 && stats.averageRating <= 5)) ||
        !(stats.mostUsedModel === null || typeof stats.mostUsedModel === 'string')) {
      throw new Error('The export statistics are missing or invalid.');
    }
    const expectedStats = calculateStats(prompts);
    if (stats.totalPrompts !== expectedStats.totalPrompts ||
        stats.averageRating !== expectedStats.averageRating ||
        stats.mostUsedModel !== expectedStats.mostUsedModel) {
      throw new Error('The export statistics do not match the prompts in the file.');
    }
    return prompts;
  }

  function showTransferMessage(message, isError) {
    storageMessage.textContent = message;
    storageMessage.classList.toggle('success', !isError);
  }

  function exportPrompts() {
    try {
      const prompts = readValidatedStoredPrompts();
      const exportData = {
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        stats: calculateStats(prompts),
        prompts
      };
      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const timestamp = exportData.exportedAt.replace(/[:.]/g, '-');
      link.href = url;
      link.download = `prompt-library-export-${timestamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      showTransferMessage(`Exported ${prompts.length} ${prompts.length === 1 ? 'prompt' : 'prompts'}.`, false);
    } catch (error) {
      showTransferMessage(`Export failed: ${error.message}`, true);
    }
  }

  function showImportDialog(prompts) {
    pendingImport = prompts;
    importError.textContent = '';
    importOptionsForm.querySelector('input[name="import-mode"][value="merge"]').checked = true;
    importConflictList.replaceChildren();

    let existing;
    try {
      existing = readValidatedStoredPrompts();
    } catch (error) {
      showTransferMessage(`Import cannot continue: ${error.message}`, true);
      return;
    }
    const existingIds = new Set(existing.map(prompt => prompt.id));
    const conflicts = prompts.filter(prompt => existingIds.has(prompt.id));
    const newCount = prompts.length - conflicts.length;
    importSummary.textContent =
      `${prompts.length} prompts found: ${newCount} new and ${conflicts.length} matching IDs.`;
    importConflicts.hidden = conflicts.length === 0;
    conflicts.forEach(prompt => {
      const row = document.createElement('label');
      row.className = 'import-conflict-row';
      const title = document.createElement('span');
      title.textContent = `${prompt.title} (${prompt.id})`;
      const choice = document.createElement('select');
      choice.dataset.promptId = prompt.id;
      choice.setAttribute('aria-label', `Resolve duplicate prompt ${prompt.title}`);
      [
        ['keep-existing', 'Keep existing'],
        ['use-import', 'Use imported']
      ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        choice.appendChild(option);
      });
      row.append(title, choice);
      importConflictList.appendChild(row);
    });
    importDialog.showModal();
  }

  function applyImport(prompts, mode, choices) {
    const backup = localStorage.getItem(STORAGE_KEY);
    const existing = readValidatedStoredPrompts();
    let result;
    let added = 0;
    let replaced = 0;
    let kept = 0;

    if (mode === 'replace') {
      result = prompts;
      replaced = existing.length;
    } else {
      const existingById = new Map(existing.map((prompt, index) => [prompt.id, index]));
      result = existing.slice();
      prompts.forEach(prompt => {
        const index = existingById.get(prompt.id);
        if (index === undefined) {
          existingById.set(prompt.id, result.length);
          result.push(prompt);
          added++;
        } else if (choices.get(prompt.id) === 'use-import') {
          result[index] = prompt;
          replaced++;
        } else {
          kept++;
        }
      });
    }

    let writeSucceeded = false;
    try {
      writePrompts(result);
      writeSucceeded = true;
      render(readPrompts());
    } catch (error) {
      let recovery = 'Existing data was left unchanged.';
      if (writeSucceeded) {
        try {
          if (backup === null) localStorage.removeItem(STORAGE_KEY);
          else localStorage.setItem(STORAGE_KEY, backup);
          render(readPrompts());
          recovery = 'The previous data was restored.';
        } catch (rollbackError) {
          recovery = `Rollback also failed: ${rollbackError.message}`;
        }
      }
      throw new Error(`Import failed: ${error.message} ${recovery}`);
    }

    return { added, replaced, kept };
  }

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `prompt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function preview(content) {
    const words = content.trim().split(/\s+/).filter(Boolean);
    const excerpt = words.slice(0, 12).join(' ');
    return words.length > 12 ? `${excerpt}…` : excerpt;
  }

  function renderStars(card, prompt) {
    const stars = card.querySelector('.stars');
    const label = card.querySelector('.rating-label');
    stars.replaceChildren();
    // Roving tabindex: the selected star (or the first, if unrated) is the tab stop.
    const tabStop = prompt.rating || 1;
    for (let n = 1; n <= 5; n++) {
      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'star' + (n <= prompt.rating ? ' filled' : '');
      star.textContent = '★';
      star.setAttribute('role', 'radio');
      star.setAttribute('aria-checked', String(n === prompt.rating));
      star.setAttribute('aria-label', `${n} out of 5 stars`);
      star.tabIndex = n === tabStop ? 0 : -1;
      star.dataset.value = String(n);
      star.addEventListener('click', () => ratePrompt(prompt.id, n));
      star.addEventListener('mouseenter', () => previewStars(stars, n));
      star.addEventListener('focus', () => previewStars(stars, n));
      star.addEventListener('keydown', event => {
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = Math.min(5, Math.max(1, n + step));
        stars.children[next - 1].focus();
      });
      stars.appendChild(star);
    }
    stars.addEventListener('mouseleave', () => previewStars(stars, prompt.rating));
    stars.addEventListener('focusout', () => previewStars(stars, prompt.rating));
    label.textContent = prompt.rating ? `${prompt.rating}/5` : 'Not rated yet';
  }

  // Reads storage, applies change(prompt), writes back, then rebuilds only this card's notes.
  function updateNotes(card, promptId, change) {
    const error = card.querySelector('.note-error');
    try {
      const prompts = readPrompts();
      const prompt = prompts.find(p => p.id === promptId);
      if (!prompt) throw new Error('This prompt no longer exists.');
      change(prompt);
      if (prompt.metadata) prompt.metadata = updateTimestamps(prompt.metadata);
      writePrompts(prompts);
      error.textContent = '';
      renderNotes(card, prompt);
      return true;
    } catch (e) {
      error.textContent = `Could not save notes: ${e.message}`;
      return false;
    }
  }

  function renderNotes(card, prompt) {
    const notesList = card.querySelector('.notes-list');
    notesList.replaceChildren();
    card.querySelector('.notes-count').textContent = prompt.notes.length ? `(${prompt.notes.length})` : '';

    prompt.notes.forEach(note => {
      const item = noteTemplate.content.firstElementChild.cloneNode(true);
      const text = item.querySelector('.note-text');
      const editBtn = item.querySelector('.edit-note');
      const deleteBtn = item.querySelector('.delete-note');
      text.textContent = note.text;
      editBtn.setAttribute('aria-label', `Edit note: ${preview(note.text)}`);
      deleteBtn.setAttribute('aria-label', `Delete note: ${preview(note.text)}`);

      deleteBtn.addEventListener('click', () => {
        updateNotes(card, prompt.id, p => { p.notes = p.notes.filter(n => n.id !== note.id); });
      });
      editBtn.addEventListener('click', () => startEdit(card, prompt, note, item));
      notesList.appendChild(item);
    });
  }

  function startEdit(card, prompt, note, item) {
    const editor = document.createElement('textarea');
    editor.className = 'note-input';
    editor.rows = 3;
    editor.maxLength = 1000;
    editor.value = note.text;
    editor.setAttribute('aria-label', 'Edit note text');

    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'note-btn';
    save.textContent = 'Save';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'note-btn';
    cancel.textContent = 'Cancel';

    const actions = item.querySelector('.note-actions');
    item.querySelector('.note-text').replaceWith(editor);
    actions.replaceChildren(save, cancel);
    editor.focus();

    cancel.addEventListener('click', () => renderNotes(card, prompt));
    save.addEventListener('click', () => {
      const text = editor.value.trim();
      const error = card.querySelector('.note-error');
      if (!text) {
        error.textContent = 'A note cannot be empty. Delete it instead.';
        editor.focus();
        return;
      }
      updateNotes(card, prompt.id, p => {
        const target = p.notes.find(n => n.id === note.id);
        if (target) target.text = text;
      });
    });
  }

  function setupNotes(card, prompt) {
    const details = card.querySelector('.notes');
    details.open = openNotes.has(prompt.id);
    details.addEventListener('toggle', () => {
      if (details.open) openNotes.add(prompt.id); else openNotes.delete(prompt.id);
    });
    renderNotes(card, prompt);

    const noteForm = card.querySelector('.note-form');
    const input = card.querySelector('.note-form .note-input');
    noteForm.addEventListener('submit', event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) {
        card.querySelector('.note-error').textContent = 'Enter some text for the note.';
        input.focus();
        return;
      }
      const ok = updateNotes(card, prompt.id, p => p.notes.push({ id: createId(), text }));
      if (ok) { input.value = ''; input.focus(); }
    });
  }

  function previewStars(stars, value) {
    Array.from(stars.children).forEach((star, i) => {
      star.classList.toggle('hover', i < value);
    });
  }

  function ratePrompt(id, value) {
    if (!Number.isInteger(value) || value < 1 || value > 5) return;
    try {
      const prompts = readPrompts();
      const prompt = prompts.find(p => p.id === id);
      if (!prompt) return;
      // Clicking the current rating clears it.
      prompt.rating = prompt.rating === value ? 0 : value;
      if (prompt.metadata) prompt.metadata = updateTimestamps(prompt.metadata);
      writePrompts(prompts);
      storageMessage.textContent = '';
      render(prompts, id);
    } catch (error) {
      showStorageError(error);
    }
  }

  function visiblePrompts(prompts) {
    const min = Number(minRatingSelect.value);
    const filtered = prompts.filter(p => p.rating >= min);
    const createdAt = prompt => prompt.metadata ? Date.parse(prompt.metadata.createdAt) : -Infinity;
    if (sortSelect.value === 'rating') {
      filtered.sort((a, b) =>
        b.rating - a.rating || createdAt(b) - createdAt(a)
      );
    } else {
      filtered.sort((a, b) => createdAt(b) - createdAt(a));
    }
    return filtered;
  }

  function render(allPrompts, focusId) {
    const prompts = visiblePrompts(allPrompts);
    list.replaceChildren();
    const total = allPrompts.length;
    count.textContent = prompts.length === total
      ? `${total} ${total === 1 ? 'prompt' : 'prompts'}`
      : `${prompts.length} of ${total} prompts`;
    emptyState.hidden = total > 0;

    const fragment = document.createDocumentFragment();
    prompts.forEach(prompt => {
      const card = cardTemplate.content.firstElementChild.cloneNode(true);
      card.querySelector('.card-title').textContent = prompt.title;
      card.querySelector('.card-preview').textContent = preview(prompt.content);
      renderMetadata(card, prompt.metadata);
      renderStars(card, prompt);
      setupNotes(card, prompt);
      card.querySelector('.delete-btn').addEventListener('click', () => {
        deletePrompt(prompt.id);
      });
      fragment.appendChild(card);
    });
    list.appendChild(fragment);

    if (focusId) {
      // Restore keyboard focus to the rated prompt's selected star after re-render.
      const target = Array.from(list.children).find((_, i) => prompts[i].id === focusId);
      const star = target && (target.querySelector('.star[tabindex="0"]'));
      if (star) star.focus();
    }
  }

  function renderMetadata(card, metadata) {
    const model = card.querySelector('.metadata-model');
    const created = card.querySelector('.metadata-created');
    const updated = card.querySelector('.metadata-updated');
    const tokenEstimate = card.querySelector('.token-estimate');
    if (!metadata) {
      model.textContent = 'Model: Not recorded';
      created.textContent = 'Created: Not recorded';
      updated.textContent = 'Updated: Not recorded';
      tokenEstimate.textContent = 'Token estimate: Not available';
      tokenEstimate.classList.add('confidence-unavailable');
      return;
    }

    model.textContent = `Model: ${metadata.model}`;
    created.textContent = `Created: ${new Date(metadata.createdAt).toLocaleString()}`;
    updated.textContent = `Updated: ${new Date(metadata.updatedAt).toLocaleString()}`;
    tokenEstimate.textContent =
      `Estimated tokens: ${metadata.tokenEstimate.min.toFixed(1)}–${metadata.tokenEstimate.max.toFixed(1)}`;
    tokenEstimate.classList.add(`confidence-${metadata.tokenEstimate.confidence}`);
    tokenEstimate.setAttribute('aria-label',
      `Token estimate confidence: ${metadata.tokenEstimate.confidence}`);
  }

  function showStorageError(error) {
    storageMessage.classList.remove('success');
    storageMessage.textContent = `Unable to access saved prompts: ${error.message}`;
    emptyState.hidden = true;
  }

  function deletePrompt(id) {
    try {
      const prompts = readPrompts().filter(prompt => prompt.id !== id);
      writePrompts(prompts);
      openNotes.delete(id);
      storageMessage.textContent = '';
      render(prompts);
    } catch (error) {
      showStorageError(error);
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    formError.textContent = '';

    const title = titleInput.value.trim();
    const model = modelInput.value;
    const content = contentInput.value.trim();
    if (!title || !model.trim() || !content) {
      formError.textContent = 'Enter a title, model name, and prompt content.';
      return;
    }

    let metadata;
    try {
      metadata = trackModel(model, content);
    } catch (error) {
      formError.textContent = error.message;
      return;
    }

    try {
      const prompts = readPrompts();
      prompts.unshift({ id: createId(), title, content, metadata, rating: 0, notes: [] });
      writePrompts(prompts);
      storageMessage.textContent = '';
      render(prompts);
      form.reset();
      titleInput.focus();
    } catch (error) {
      showStorageError(error);
    }
  });

  function refresh() {
    try {
      render(readPrompts());
    } catch (error) {
      showStorageError(error);
    }
  }
  sortSelect.addEventListener('change', refresh);
  minRatingSelect.addEventListener('change', refresh);

  exportButton.addEventListener('click', exportPrompts);
  importButton.addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', async () => {
    const file = importFileInput.files && importFileInput.files[0];
    importFileInput.value = '';
    if (!file) return;

    try {
      let documentData;
      try {
        documentData = JSON.parse(await file.text());
      } catch (error) {
        throw new Error(`Could not read the selected file as JSON: ${error.message}`);
      }
      showImportDialog(validateImportDocument(documentData));
    } catch (error) {
      showTransferMessage(`Import failed: ${error.message}`, true);
    }
  });
  importOptionsForm.addEventListener('change', event => {
    if (event.target.name === 'import-mode') {
      importConflicts.hidden = event.target.value !== 'merge' ||
        importConflictList.children.length === 0;
    }
  });
  document.getElementById('cancel-import-btn').addEventListener('click', () => {
    importDialog.close();
  });
  importDialog.addEventListener('close', () => {
    pendingImport = null;
  });
  importOptionsForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!pendingImport) {
      importError.textContent = 'There is no validated import file to apply.';
      return;
    }

    const importedPrompts = pendingImport;
    const mode = new FormData(importOptionsForm).get('import-mode');
    const choices = new Map(
      Array.from(importConflictList.querySelectorAll('select')).map(select =>
        [select.dataset.promptId, select.value]
      )
    );
    try {
      const result = applyImport(importedPrompts, mode, choices);
      importDialog.close();
      const message = mode === 'replace'
        ? `Replaced your library with ${importedPrompts.length} imported ${importedPrompts.length === 1 ? 'prompt' : 'prompts'}.`
        : `Import complete: ${result.added} added, ${result.replaced} replaced, ${result.kept} existing ${result.kept === 1 ? 'prompt kept' : 'prompts kept'}.`;
      showTransferMessage(message, false);
    } catch (error) {
      importError.textContent = error.message;
    }
  });

  try {
    render(readPrompts());
  } catch (error) {
    showStorageError(error);
  }
})();
