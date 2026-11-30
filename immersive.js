// Lightweight enhancements to the existing native media experience.
(() => {
  const progress = document.querySelector('[data-reading-progress]');
  let framePending = false;
  function updateReadingProgress() {
    framePending = false;
    const distance = document.documentElement.scrollHeight - window.innerHeight;
    progress?.style.setProperty('--read-progress', distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0);
  }
  function scheduleProgress() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(updateReadingProgress);
  }
  window.addEventListener('scroll', scheduleProgress, { passive: true });
  window.addEventListener('resize', scheduleProgress, { passive: true });
  updateReadingProgress();

  const showcase = document.querySelector('.showcase');
  if (!showcase) return;
  const picker = showcase.querySelector('[data-stage-picker]');
  const projects = [...picker.querySelectorAll('[data-stage-select]')];
  const count = showcase.querySelector('[data-project-count]');
  const preview = showcase.querySelector('[data-stage-preview]');
  let currentProject = '';

  function syncProject() {
    const active = projects.findIndex(button => button.getAttribute('aria-pressed') === 'true');
    if (active < 0) return;
    const selected = projects[active];
    const project = selected.dataset.stageSelect;
    if (count) count.textContent = `${active + 1} / ${projects.length}`;
    if (project !== currentProject) {
      currentProject = project;
      showcase.dataset.currentProject = project;
    }
    syncPreviewProgress();
  }
  function syncPreviewProgress() {
    const selected = projects.find(button => button.getAttribute('aria-pressed') === 'true');
    const running = preview.dataset.stageProject === currentProject && Number.isFinite(preview.duration) && preview.duration > 0 && !preview.paused;
    selected?.style.setProperty('--preview-progress', running ? Math.max(.02, preview.currentTime / preview.duration) : 1);
  }
  new MutationObserver(syncProject).observe(picker, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  for (const name of ['timeupdate', 'pause', 'playing', 'emptied']) preview.addEventListener(name, syncPreviewProgress);
  syncProject();

})();
