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
  const share = showcase.querySelector('[data-share-project]');
  const screenStatus = showcase.querySelector('[data-stage-status]');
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
      const url = new URL(location.href);
      // Initial load keeps the clean homepage URL; selections become shareable.
      if (syncProject.initialized) {
        url.searchParams.set('work', project);
        history.replaceState(history.state, '', url);
      }
      syncProject.initialized = true;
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

  if (share) {
    share.hidden = false;
    share.addEventListener('click', async () => {
      const url = new URL(location.href);
      url.search = '';
      url.hash = 'work';
      url.searchParams.set('work', currentProject);
      // A local preview shares the public project, not a localhost address.
      if (['localhost', '127.0.0.1'].includes(url.hostname)) {
        url.protocol = 'https:';
        url.host = 'chicagoshots.com';
        url.port = '';
      }
      try {
        await navigator.clipboard.writeText(url.href);
        screenStatus.textContent = 'Project link copied.';
      } catch {
        screenStatus.replaceChildren('Copy this project link: ');
        const link = document.createElement('a');
        link.href = url.href;
        link.textContent = url.href;
        screenStatus.append(link);
      }
    });
  }
})();
