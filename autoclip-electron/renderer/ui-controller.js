// UI Controller for Electron Renderer
// Handles IPC events from AutoClip Python Engine and Updates UI

// Global App State - Single Source of Truth
window.appState = window.appState || {
  hasRunOnce: false,
  isProcessing: false,
  currentJob: null, // { input, step, percent, elapsed, remaining }
  clips: [],
  logs: []
};

class UIController {
  constructor() {
    this.listenersAttached = false;
    this.updateInterval = null;
    this.init();
  }

  async init() {
    console.log("[UI] ===== Initializing UIController =====");

    // Sidebar State
    this.isSidebarCollapsed = localStorage.getItem('sidebar_collapsed') === 'true';
    this.jobs = this.loadProjects();
    this.pendingQueue = [];

    // Load Data from Backend (Async)
    this.history = [];
    this.clipsFiles = [];
    this.stats = {
      totalClips: 0,
      totalTime: 0,
      storageUsed: 0,
      successCount: 0
    };

    try {
        this.history = await window.electronAPI.getHistory();
        this.clipsFiles = await window.electronAPI.getClips();
        this.updateStatsFromHistory();
    } catch(e) {
        console.error("Failed to load backend data:", e);
    }

    // Bind events from Python engine (IPC)
    if (!this.listenersAttached) {
      window.electronAPI.onEvent((event, data) => {
        switch (data.type) {
          case "state":
            if (data.status === 'started') this.handleEngineStarted(data);
            if (data.status === 'completed') this.handleEngineComplete(data);
            break;
          case "progress":
            this.handleEngineProgress(data);
            break;
          case "log":
            this.handleEngineLog(data);
            break;
          case "error":
            this.handleEngineError(data);
            break;
          case "clip":
            this.handleEngineClip(data);
            break;
          case "subtitle":
            this.handleEngineSubtitle(data);
            break;
          case "complete":
            this.handleEngineComplete(data);
            // Refresh history on complete
            this.refreshData();
            break;
        }
      });
      this.listenersAttached = true;
    }
    // Apply initial sidebar state
    this.initSidebar();

    // Start polling backup
    this.startPolling();
    // this.simulateSystemStats(); // REMOVED DUMMY STATS

    // Initial UI Update
    this.updateUI();
  }

  async refreshData() {
      try {
        this.history = await window.electronAPI.getHistory();
        this.clipsFiles = await window.electronAPI.getClips();
        this.updateStatsFromHistory();
        this.updateUI(); 
      } catch(e) { console.error(e); }
  }

  updateStatsFromHistory() {
      // Calculate derived stats
      this.stats.totalClips = this.clipsFiles.length;
      this.stats.successCount = this.history.filter(h => h.status === 'Success').length;
      
      // Calculate total storage
      const totalBytes = this.clipsFiles.reduce((acc, curr) => acc + (curr.size || 0), 0);
      this.stats.storageUsed = (totalBytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
      
      // Update Dashboard UI if active
      if (window.router && window.router.currentPage === 'dashboard') {
          this.updateDashboardStats();
      }
  }
  
  // ... (updateDashboardStats and renderRecentProjectsDashboard remain same as previous step if valid, but let's assume they are already there or re-declare if needed) ...
  // Since I am replacing a block that might cut them off, I will include them to be safe if overlapping. 
  // Wait, previous replace ended at initSidebar. So I should append or replace the refreshData block properly.
  
  updateHistoryPage() {
    const listContainer = document.getElementById('history-container');
    if (!listContainer) return;

    if (this.history.length === 0) {
        listContainer.innerHTML = `
          <div class="glass-card p-10 text-center">
            <svg class="w-16 h-16 mx-auto mb-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path>
            </svg>
            <div class="text-gray-400">No history yet</div>
            <p class="text-sm text-gray-500 mt-1">Your processed projects will appear here</p>
          </div>`;
        return;
    }

    listContainer.innerHTML = this.history.map(item => `
        <div class="glass-card p-4 hover:border-blue-500/30 transition-all cursor-pointer group">
            <div class="flex gap-4">
                <div class="w-32 h-20 rounded-lg overflow-hidden bg-gray-900 flex-shrink-0 flex items-center justify-center">
                     <svg class="w-8 h-8 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                     </svg>
                </div>
                
                <div class="flex-1 min-w-0">
                    <div class="flex justify-between items-start mb-1">
                        <div>
                            <div class="text-sm font-medium text-white">${item.type || 'Processed Video'}</div>
                            <div class="text-xs text-gray-500 truncate max-w-md">ID: #${item.id.substr(-6)}</div>
                        </div>
                        <span class="text-xs px-2 py-1 rounded bg-green-500/10 text-green-400 border border-green-500/20">${item.status || 'Completed'}</span>
                    </div>
                    
                    <div class="flex items-center gap-4 mt-2 text-xs text-gray-500">
                        <span class="flex items-center gap-1">
                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                            ${new Date(item.date).toLocaleDateString()}
                        </span>
                        <span class="flex items-center gap-1">
                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path></svg>
                            ${item.outputCount || 0} clips
                        </span>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
  }

  updateClipsPage() {
      const container = document.getElementById('clips-container');
      if (!container) return;
      
      if (this.clipsFiles.length === 0) {
          // Keep empty state
          return;
      }
      
      container.innerHTML = this.clipsFiles.map(clip => `
        <div class="glass-card p-0 overflow-hidden group hover:border-blue-500/50 transition-all">
            <div class="aspect-video bg-black relative">
                <video src="${clip.path}" class="w-full h-full object-cover" controls preload="metadata"></video>
            </div>
            <div class="p-3">
                <div class="text-sm font-medium text-white truncate" title="${clip.name}">${clip.name}</div>
                <div class="text-xs text-gray-500 mt-1 flex justify-between">
                    <span>${(clip.size / (1024*1024)).toFixed(1)} MB</span>
                    <span>${new Date(clip.date).toLocaleDateString()}</span>
                </div>
                <div class="mt-3 flex gap-2">
                    <button class="flex-1 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs font-medium text-gray-300 transition-colors" onclick="window.electronAPI.showItemInFolder('${clip.path.replace(/\\/g, '\\\\')}')">
                        Show in Folder
                    </button>
                    <button class="px-2 py-1.5 rounded bg-red-500/10 hover:bg-red-500/20 text-xs font-medium text-red-400 transition-colors" onclick="window.electronAPI.deleteFile('${clip.path.replace(/\\/g, '\\\\')}').then(() => window.uiController.refreshData())">
                       Trash
                    </button>
                </div>
            </div>
        </div>
      `).join('');
  }

  updateDashboardStats() {
      // Update DOM elements
      const els = {
          totalVideos: document.querySelector('.stat-total-videos'),
          clipsGenerated: document.querySelector('.stat-clips-generated'),
          storageUsed: document.querySelector('.stat-storage-used')
      };
      
      if (els.totalVideos) els.totalVideos.textContent = this.history.length;
      if (els.clipsGenerated) els.clipsGenerated.textContent = this.stats.totalClips;
      if (els.storageUsed) els.storageUsed.textContent = this.stats.storageUsed;
      
      // Update Recent Projects List
      this.renderRecentProjectsDashboard();
  }

  renderRecentProjectsDashboard() {
      const listContainer = document.querySelector('.recent-projects-list');
      if (!listContainer) return;
      
      if (this.history.length === 0) {
          listContainer.innerHTML = `<div class="text-gray-500 text-center py-4">No recent projects</div>`;
          return;
      }
      
      const html = this.history.slice(0, 5).map(item => `
        <div class="flex items-center justify-between p-4 bg-white/5 rounded-lg border border-white/5 hover:border-white/10 transition-colors">
            <div class="flex items-center gap-4">
                <div class="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center text-blue-400">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                </div>
                <div>
                    <h4 class="font-medium text-white">${item.type || 'Project'} #${item.id.substr(-4)}</h4>
                    <p class="text-sm text-gray-400">${new Date(item.date).toLocaleDateString()} • ${item.outputCount || 0} Clips</p>
                </div>
            </div>
            <div class="px-3 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400">
                Completed
            </div>
        </div>
      `).join('');
      
      listContainer.innerHTML = html;
  }


  initSidebar() {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    
    // Inject titles for tooltips on nav items
    const navItems = sidebar.querySelectorAll('.nav-item');
    navItems.forEach(item => {
      const textSpan = item.querySelector('span');
      if (textSpan && !item.getAttribute('title')) {
        item.setAttribute('title', textSpan.innerText);
      }
    });

    // Ensure sidebar is always expanded
    sidebar.classList.remove('collapsed');
  }
  
  toggleSidebar() {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    
    this.isSidebarCollapsed = !this.isSidebarCollapsed;
    
    if (this.isSidebarCollapsed) {
      sidebar.classList.add('collapsed');
    } else {
      sidebar.classList.remove('collapsed');
    }
    
    localStorage.setItem('sidebar_collapsed', this.isSidebarCollapsed);
  }


  startPolling() {
    if (this.updateInterval) return;

    this.updateInterval = setInterval(() => {
      if (window.appState.isProcessing) {
        console.log("[UI] Polling - isProcessing:", true, "currentPage:", window.router?.currentPage);

        // Update queue if on queue page
        if (window.router?.currentPage === 'queue') {
          this.updateQueue();
        }
      }
    }, 500);

    console.log("[UI] Polling started");
  }

  stopPolling() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
      console.log("[UI] Polling stopped");
    }
  }

  // --- STORAGE HELPERS ---
  loadProjects() {
    try {
      const stored = localStorage.getItem('autoclip_projects');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      console.error("Failed to load projects", e);
      return [];
    }
  }

  saveProjects() {
    localStorage.setItem('autoclip_projects', JSON.stringify(this.jobs));
    this.updateRecentProjectsList(); // Refresh UI whenever saved
  }

  createProject(data) {
    const newProject = {
      id: Date.now().toString(),
      name: data.name || "Untitled Project",
      type: data.type || "Video Processing",
      totalClips: data.totalClips || 0,
      completedClips: 0,
      status: 'processing',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    this.jobs.unshift(newProject); // Add to top
    this.saveProjects();
    this.activeProjectId = newProject.id;
    return newProject;
  }

  updateProjectStatus(id, status, updates = {}) {
    const project = this.jobs.find(j => j.id === id);
    if (project) {
      project.status = status;
      project.updatedAt = Date.now();
      Object.assign(project, updates);
      this.saveProjects();
    }
  }

  // --- IPC HANDLERS ---

  handleEngineStarted(data) {
    console.log("[UI] ===== ENGINE STARTED =====");
    console.log("[UI] Data:", data);
    console.log("[UI] Active Project ID:", this.activeProjectId);

    const activeProject = this.activeProjectId
      ? this.jobs.find(j => j.id === this.activeProjectId)
      : null;

    console.log("[UI] Active Project:", activeProject);

    // Update State - ALWAYS initialize currentJob
    window.appState.isProcessing = true;
    window.appState.hasRunOnce = true;
    window.appState.currentJob = {
      input: activeProject?.name || data.input || 'Processing Video...',
      step: 'Starting...',
      percent: 0,
      elapsed: '0s',
      remaining: 'Calculating...'
    };

    console.log("[UI] State updated:", window.appState);
    console.log("[UI] Navigating to queue...");

    // Create Persistent Project Record if missing
    if (!this.activeProjectId) {
      this.createProject({
        name: "Auto-Started Job",
        type: "Unknown Source",
        totalClips: 5
      });
    }

    // UI Action: navigate -> queue
    if (window.router) window.router.navigate('queue');
    this.updateUI();
  }

  handleEngineProgress(data) {
    console.log("[UI] ===== PROGRESS UPDATE =====");
    console.log("[UI] Progress data:", data);
    console.log("[UI] Current job before:", window.appState.currentJob);
    console.log("[UI] isProcessing:", window.appState.isProcessing);

    // Defensive: Initialize if missing
    if (!window.appState.currentJob) {
      console.warn("[UI] WARNING: currentJob was null! Reinitializing...");
      window.appState.currentJob = {
        input: 'Processing...',
        step: 'Unknown',
        percent: 0,
        elapsed: '0s',
        remaining: 'Calculating...'
      };
    }

    // Update State (Store full data object for sub-step info)
    window.appState.currentJob.step = this.getStepDisplayName(data.step);
    window.appState.currentJob.percent = Math.min(100, Math.max(0, data.percent || 0));
    window.appState.currentJob.rawStepData = data; // Store raw data for helper

    if (data.elapsed) window.appState.currentJob.elapsed = data.elapsed;
    if (data.remaining) window.appState.currentJob.remaining = data.remaining;

    console.log("[UI] Current job after:", window.appState.currentJob);
    console.log("[UI] Current page:", window.router?.currentPage);
    console.log("[UI] Calling updateQueue()...");

    // Update UI - Force update
    this.updateQueue();
  }

  handleEngineLog(data) {
    console.log('[UI] 📝 Log:', data.message);
    
    // Append Log
    window.appState.logs.push({
      timestamp: new Date().toISOString(),
      message: data.message,
      level: data.level,
      type: data.level === 'WARNING' ? 'warning' : (data.level === 'ERROR' ? 'error' : 'info')
    });
    
    // Update both log pages
    this.updateLogs(); // For Logs page
    this.updateLiveLogs(); // For Dashboard live panel
  }
  
  updateLiveLogs() {
    // Target both Dashboard and Queue log containers
    const containers = [
        document.getElementById('live-logs-container'),
        document.getElementById('queue-logs-container')
    ];

    containers.forEach(container => {
        if (!container) return;

        if (window.appState.logs.length === 0) {
          container.innerHTML = `<div class="text-gray-500 italic">Waiting for processing to start...</div>`;
          return;
        }

        // Show last 20 logs
        const recentLogs = window.appState.logs.slice(-20);
        
        const logsHtml = recentLogs.map(log => {
          let colorClass = 'text-gray-300';
          const time = new Date(log.timestamp).toLocaleTimeString('en-US', { hour12: false });
          
          if (log.level === 'WARNING') colorClass = 'text-yellow-400';
          if (log.level === 'ERROR') colorClass = 'text-red-400';
          if (log.level === 'INFO') colorClass = 'text-blue-300';
          
          return `<div class="${colorClass}"><span class="text-gray-500">[${time}]</span> ${log.message}</div>`;
        }).join('');

        container.innerHTML = logsHtml;
        container.scrollTop = container.scrollHeight; // Auto-scroll to bottom
    });
  }
  
  clearLogs() {
    window.appState.logs = [];
    this.updateLogs();
    this.updateLiveLogs();
    console.log('[UI] Logs cleared');
  }
  
  downloadLogs() {
    if (window.appState.logs.length === 0) {
      alert('No logs to download');
      return;
    }
    
    // Format logs as text
    const logsText = window.appState.logs.map(log => {
      const time = new Date(log.timestamp).toLocaleString();
      return `[${time}] [${log.level || 'INFO'}] ${log.message}`;
    }).join('\n');
    
    // Create blob and download
    const blob = new Blob([logsText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `autoclip-logs-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    console.log('[UI] Logs downloaded');
  }

  handleEngineError(data) {
    console.log("[UI] ===== ENGINE ERROR =====");
    console.log("[UI] Error:", data);

    // Update State
    window.appState.isProcessing = false;
    window.appState.logs.push({
      timestamp: new Date().toISOString(),
      message: data.message,
      type: 'error'
    });

    // Update Persistent Project Status
    if (this.activeProjectId) {
      this.updateProjectStatus(this.activeProjectId, 'error');
      
      const project = this.jobs.find(j => j.id === this.activeProjectId);
      if (project) {
        this.addToHistory({
          name: project.name,
          input: project.type === 'youtube' ? project.url : project.filePath,
          status: 'failed',
          clipsCount: 0,
          totalDuration: 0,
          type: project.type,
          error: data.message
        });
      }
    }

    // REMOVED: Auto-navigate to logs - Let user decide
    // if (window.router) window.router.navigate('logs');

    // Update UI on current page
    this.updateUI();

    // Show error alert
    alert(`Error: ${data.message}\n\nCheck Logs page for details.`);

    // --- QUEUE HANDLING ON ERROR ---
    // Even if one fails, we should continue the queue
    if (this.pendingQueue.length > 0) {
        // Short delay to avoid loop if instant fail
        setTimeout(async () => {
            console.log("[UI] Previous job failed. Starting next job from queue...");
            const nextJob = this.pendingQueue.shift(); 
            this.activeProjectId = nextJob.project.id;
            this.updateProjectStatus(this.activeProjectId, 'processing');
            await window.electronAPI.startEngine(nextJob.payload);
             if (window.router) window.router.navigate('dashboard.html');
        }, 2000);
    } else {
        this.activeProjectId = null;
    }
  }

  handleEngineClip(data) {
    // Add Clip to Runtime State
    window.appState.clips.push({
      file: data.file,
      duration: data.duration,
      subtitled: false
    });

    // Update Persistent Project Stats
    if (this.activeProjectId) {
      const project = this.jobs.find(j => j.id === this.activeProjectId);
      if (project) {
        this.updateProjectStatus(this.activeProjectId, 'processing', {
          completedClips: (project.completedClips || 0) + 1
        });
      }
    }

    // Also log it
    this.handleEngineLog({ message: `Clip created: ${data.file}`, level: 'INFO' });
  }

  handleEngineSubtitle(data) {
    // Update clip status or log global subtitle
    if (data.clip === 'global') {
      this.handleEngineLog({ message: `Subtitle generated: ${data.subtitle}`, level: 'INFO' });
    } else {
      const clip = window.appState.clips.find(c => c.file === data.clip);
      if (clip) clip.subtitled = true;
    }
  }

  async handleEngineComplete(data) {
    // Update State
    window.appState.isProcessing = false;
    window.appState.currentJob = null;

    // Update Persistent Project Status
    if (this.activeProjectId) {
      this.updateProjectStatus(this.activeProjectId, 'completed');
      
      // Get project details
      const project = this.jobs.find(j => j.id === this.activeProjectId);
      if (project) {
        this.addToHistory({
          name: project.name,
          input: project.type === 'youtube' ? project.url : project.filePath,
          status: 'completed',
          clipsCount: data.result ? data.result.total_clips : 0,
          totalDuration: data.result ? data.result.total_duration : 0,
          outputDir: data.result ? data.result.output_dir : '',
          type: project.type,
          thumbnail: null // Will be handled by helper using input
        });
      }
    }

    if (data.result && data.result.clips) {
      // Refresh clips from final result if available
    }

    // --- QUEUE HANDLING ---
    if (this.pendingQueue.length > 0) {
        console.log("[UI] Job finished. Starting next job from queue...");
        const nextJob = this.pendingQueue.shift(); // Get next
        
        // Reset state for next job
        this.activeProjectId = nextJob.project.id;
        
        // Update status
        this.updateProjectStatus(this.activeProjectId, 'processing');
        
        // Start Engine
        await window.electronAPI.startEngine(nextJob.payload);
        
        // Notify
        // alert(`Starting next project: ${nextJob.project.name}`); // Maybe too intrusive?
        return; // Don't navigate to clips yet, waiting for next job? 
        // Actually, user might want to see clips of A while B is running.
        // But dashboard shows B running.
        // Let's navigate to dashboard to show B running.
        if (window.router) window.router.navigate('dashboard.html');
    } else {
        this.activeProjectId = null;
        // All done
        if (window.router) window.router.navigate('clips');
    }
    
    this.updateUI();
  }


  // --- UI UPDATERS ---

  updateUI() {
    // Dispatch updates to different sections based on current page/presence
    this.updateDashboard();
    this.updateQueue();
    this.updateLogs();
    this.updateClips();
    this.updateStats(); // Global stats usually in sidebar or dashboard
  }

  updateDashboard() {
    this.updateRecentProjectsList(); // Render Dynamic List

    const dashboardContainer = document.querySelector('.dashboard-content');
    if (!dashboardContainer) return;

    const hasRunOnce = window.appState.hasRunOnce;

    // If we are on dashboard html
    if (!hasRunOnce) {
      // Show empty State
      const emptyState = document.getElementById('dashboard-empty');
      const statsState = document.getElementById('dashboard-stats');
      if (emptyState) emptyState.classList.remove('hidden');
      if (statsState) statsState.classList.add('hidden');
    } else {
      // Show Stats
      const emptyState = document.getElementById('dashboard-empty');
      const statsState = document.getElementById('dashboard-stats');
      if (emptyState) emptyState.classList.add('hidden');
      if (statsState) statsState.classList.remove('hidden');

      // Render Stats
      this.setText('#stat-active-jobs', window.appState.isProcessing ? '1' : '0');
      this.setText('#stat-in-queue', window.appState.isProcessing ? '1' : '0'); // Fix: Update Queue Stat
      this.setText('#stat-total-clips', window.appState.clips.length);
      this.setText('#stat-errors', window.appState.logs.filter(l => l.type === 'error').length);
    }
  }

  updateRecentProjectsList() {
    const listContainer = document.getElementById('recent-projects-list');
    if (!listContainer) return;

    const recentJobs = this.jobs.slice(0, 5); // Get top 5

    if (recentJobs.length === 0) {
      listContainer.innerHTML = `
            <div class="flex flex-col items-center justify-center h-full text-gray-500 py-8">
                <p>No recent projects</p>
            </div>
        `;
      return;
    }

    listContainer.innerHTML = recentJobs.map(job => {
      // Determine badge color
      let statusColor = 'text-gray-400 bg-gray-500/10 border-gray-500/20';
      if (job.status === 'processing') statusColor = 'text-blue-400 bg-blue-500/10 border-blue-500/20';
      if (job.status === 'completed') statusColor = 'text-green-400 bg-green-500/10 border-green-500/20';
      if (job.status === 'error') statusColor = 'text-red-400 bg-red-500/10 border-red-500/20';

      // Sync with active job state if this is the currently running project
      let progress = job.totalClips > 0 ? Math.round((job.completedClips / job.totalClips) * 100) : 0;
      let clipsText = `${job.completedClips}/${job.totalClips} Clips`;
      
      // If this project is currently processing, use live state for smoother updates
      if (job.status === 'processing' && window.appState.isProcessing && this.activeProjectId === job.id) {
          // Use the main progress percent for the bar if we are doing initial steps (downloading/transcribing)
          // or stay with clip count if we are in clip generation phase
          if (window.appState.currentJob && window.appState.currentJob.percent) {
              // Creating a composite view: Show step name if not clips yet
              const currentStep = window.appState.currentJob.step || '';
              if (!currentStep.includes('Clips')) {
                   clipsText = currentStep; // Show "Downloading..." instead of "0/5 Clips"
                   progress = window.appState.currentJob.percent;
              } else {
                   // If rendering clips, rely on the saved clip count which updates via handleEngineClip
                   // But maybe currentJob has more granular percent?
                   // Let's stick to saved clip count to be safe, but update text
                   clipsText = `${job.completedClips}/${job.totalClips} Clips`;
              }
          }
      }

      return `
        <div class="border-t border-gray-800 pt-3 pb-1 first:border-0 first:pt-0">
            <div class="flex justify-between items-start mb-1">
                <div>
                    <div class="text-white font-medium text-sm truncate max-w-[150px]" title="${job.name}">${job.name}</div>
                    <div class="text-[10px] text-gray-400">${job.type}</div>
                </div>
                <div class="text-right">
                     <span class="inline-block px-1.5 py-0.5 rounded text-[9px] border ${statusColor} uppercase font-bold tracking-wider mb-1">
                        ${job.status}
                    </span>
                     <div class="text-[10px] text-gray-500">${new Date(job.updatedAt).toLocaleDateString()}</div>
                </div>
            </div>
            
            <div class="flex items-center gap-2 mt-1">
                <div class="flex-1 h-1.5 bg-gray-800 rounded-full overflow-hidden">
                    <div class="h-full bg-blue-500 rounded-full transition-all duration-500" style="width: ${progress}%"></div>
                </div>
                <div class="text-[10px] text-gray-400 whitespace-nowrap truncate max-w-[100px]">${clipsText}</div>
            </div>
        </div>
        `;
    }).join('');
  }

  // ... (rest of simple updaters) ...


  updateQueue() {
    console.log("[UI] ===== UPDATE QUEUE =====");
    console.log("[UI] isProcessing:", window.appState.isProcessing);
    console.log("[UI] currentJob:", window.appState.currentJob);

    const queueContainer = document.getElementById('queue-container');

    if (!queueContainer) {
      // Not on queue page, ignore
      return;
    } // Prevent event bubbling to nav-item or global listeners
    queueContainer.onclick = (e) => {
      e.stopPropagation();
    };

    if (!window.appState.isProcessing || !window.appState.currentJob) {
      console.log("[UI] Rendering EMPTY state");
      queueContainer.innerHTML = `
            <div class="text-center text-gray-500 py-4 flex flex-col items-center justify-center">
                <div class="text-sm italic">No active jobs running</div>
            </div>
          `;
      return;
    }

    console.log("[UI] Rendering ACTIVE job state");

    // Active Job State
    const job = window.appState.currentJob;
    const progressPercent = Math.min(100, Math.max(0, job.percent || 0));
    
    // Determine thumbnail source
    const thumbnailHtml = this.getQueueThumbnailHtml(job.input);

    queueContainer.innerHTML = `
          <div class="glass-card p-4 border border-blue-500/30 bg-blue-500/5">
              <div class="flex gap-4">
                  <!-- Thumbnail -->
                  <div class="w-32 h-20 rounded-lg overflow-hidden bg-gray-900 flex-shrink-0">
                      ${thumbnailHtml}
                  </div>
                  
                  <!-- Content -->
                  <div class="flex-1 min-w-0">
                      <div class="flex justify-between items-start mb-2">
                          <div>
                              <div class="text-sm font-medium text-white truncate max-w-[250px]" title="${job.input}">
                                  ${job.input}
                              </div>
                              <div class="text-xs text-gray-500">Processing...</div>
                          </div>
                          <div class="text-xs font-bold text-blue-400 bg-blue-500/10 px-2 py-1 rounded border border-blue-500/20">RUNNING</div>
                      </div>
                      
                      <div class="flex justify-between text-xs text-gray-400 mb-1">
                          <span>${job.step}</span>
                          <span>${progressPercent.toFixed(0)}%</span>
                      </div>

                      <div class="progress-container mb-2">
                          <div class="gradient-progress" style="width: ${progressPercent}%; transition: width 0.3s ease;"></div>
                      </div>
                      
                      <div class="flex justify-between items-center">
                          <div class="text-[10px] text-blue-400 font-mono opacity-80">
                              ${job.rawStepData ? this.getSubStepInfo(job.rawStepData) : ''}
                          </div>
                          <button onclick="window.uiController.stopEngine()" class="p-1 rounded hover:bg-white/10 text-gray-400 transition-colors" title="Stop">
                              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                          </button>
                      </div>
                  </div>
              </div>
          </div>
        `;

    // --- RENDER PENDING QUEUE ---
    if (this.pendingQueue && this.pendingQueue.length > 0) {
        const pendingHtml = this.pendingQueue.map((item, index) => {
            const thumbHtml = this.getQueueThumbnailHtml(item.payload.input);
            return `
            <div class="bg-gray-800/50 rounded-xl p-3 border border-gray-700/50 mt-3 relative overflow-hidden group">
               <div class="absolute left-0 top-0 bottom-0 w-1 bg-yellow-500/50"></div>
               <div class="flex gap-3">
                   <!-- Thumbnail -->
                   <div class="w-24 h-14 rounded overflow-hidden bg-gray-900 flex-shrink-0">
                       ${thumbHtml}
                   </div>
                   <!-- Content -->
                   <div class="flex-1 min-w-0 flex items-center justify-between">
                       <div>
                            <div class="text-sm font-medium text-gray-300">${item.project.name}</div>
                            <div class="text-xs text-gray-500 truncate max-w-[200px]">${item.payload.input}</div>
                       </div>
                       <div class="flex items-center gap-2">
                            <span class="text-[10px] px-2 py-0.5 rounded bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 font-medium">#${index + 1}</span>
                            <span class="text-xs px-2 py-1 rounded bg-gray-700 text-gray-400 font-medium">WAITING</span>
                       </div>
                   </div>
               </div>
            </div>
        `}).join('');

        queueContainer.innerHTML += `
            <div class="mt-6 mb-2">
                <h3 class="text-xs font-bold text-gray-500 uppercase tracking-widest pl-1">Up Next (${this.pendingQueue.length})</h3>
            </div>
            ${pendingHtml}
        `;
    }

    console.log("[UI] Queue HTML rendered successfully");
  }

  updateLogs() {
    const logsContainer = document.getElementById('logs-container');
    if (!logsContainer) return;

    if (window.appState.logs.length === 0) {
      logsContainer.innerHTML = `<div class="text-gray-500 text-center italic mt-10">No logs available</div>`;
      return;
    }

    const logsHtml = window.appState.logs.map(log => {
      let colorClass = 'text-gray-300';
      let icon = '<svg class="w-3 h-3 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>';

      if (log.type === 'warning') {
        colorClass = 'text-yellow-400';
        icon = '<svg class="w-3 h-3 text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>';
      }
      if (log.type === 'error') {
        colorClass = 'text-red-400';
        icon = '<svg class="w-3 h-3 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>';
      }

      return `<div class="font-mono text-sm py-1 flex items-start gap-2 ${colorClass}">
            <span class="opacity-50 text-xs whitespace-nowrap pt-0.5">[${new Date(log.timestamp).toLocaleTimeString()}]</span>
            <span class="mt-0.5">${icon}</span>
            <span>${log.message}</span>
          </div>`;
    }).join('');

    logsContainer.innerHTML = logsHtml;
    logsContainer.scrollTop = logsContainer.scrollHeight;
  }

  updateClips() {
    const clipsContainer = document.getElementById('clips-container');
    if (!clipsContainer) return;

    if (window.appState.clips.length === 0) {
      clipsContainer.innerHTML = `
            <div class="col-span-full glass-card text-center text-gray-400 p-10 flex flex-col items-center justify-center">
                <svg class="w-16 h-16 mb-4 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"></path></svg>
                <div class="text-lg">No Clips Generated Yet</div>
                <p class="text-sm text-gray-500 mt-2">Create a new project to generate clips</p>
            </div>
          `;
    } else {
      // Render Grid with enhanced features
      clipsContainer.innerHTML = window.appState.clips.map((clip, index) => `
            <div class="glass-card p-3 group hover:border-blue-500/30 transition-all duration-300 relative" data-clip-index="${index}">
                <!-- Checkbox -->
                <div class="absolute top-4 left-4 z-10">
                    <input type="checkbox" class="clip-checkbox w-5 h-5 rounded bg-gray-800 border-gray-600 text-blue-500 focus:ring-blue-500 cursor-pointer" data-index="${index}">
                </div>
                
                <!-- Video Preview -->
                <div class="aspect-video bg-black rounded mb-3 overflow-hidden relative">
                    <video src="file://${clip.file}" class="w-full h-full object-cover" controls preload="metadata"></video>
                </div>
                
                <!-- Filename (Editable) -->
                <div class="flex items-center gap-2 mb-2">
                    <input type="text" 
                           class="clip-filename flex-1 text-xs font-mono text-gray-300 bg-transparent border-b border-transparent hover:border-gray-600 focus:border-blue-500 focus:outline-none truncate transition-colors"
                           value="${clip.file.split(/[\\\\/]/).pop()}"
                           data-original="${clip.file}"
                           data-index="${index}"
                           title="Click to rename">
                    <button class="rename-btn p-1 hover:bg-white/10 rounded text-gray-500 hover:text-white transition-colors hidden" data-index="${index}" title="Save rename">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    </button>
                </div>
                
                <!-- Info & Actions -->
                <div class="flex justify-between items-center">
                    <div class="flex items-center gap-2">
                        <span class="flex items-center gap-1 text-xs bg-gray-800 px-2 py-1 rounded text-gray-300">
                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                            ${clip.duration}s
                        </span>
                        
                        ${clip.subtitled ? `
                        <span class="flex items-center gap-1 text-[10px] text-green-400 border border-green-500/20 px-1.5 py-0.5 rounded" title="Subtitled">
                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z"></path></svg>
                            CC
                        </span>` : ''}
                    </div>
                    
                    <!-- Action Buttons -->
                    <div class="flex items-center gap-1">
                        <!-- Open Folder -->
                        <button class="open-folder-btn p-1.5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors" title="Open in Folder" data-path="${clip.file}">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>
                        </button>
                        
                        <!-- Export/Download -->
                        <button class="export-btn p-1.5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors" title="Export/Download" data-path="${clip.file}">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                        </button>
                        
                        <!-- Delete -->
                        <button class="delete-btn p-1.5 hover:bg-red-500/20 rounded-lg text-gray-400 hover:text-red-400 transition-colors" title="Delete Clip" data-index="${index}" data-path="${clip.file}">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                        </button>
                    </div>
                </div>
            </div>
          `).join('');
      
      // Attach event listeners
      this.attachClipEventListeners();
    }
  }
  
  attachClipEventListeners() {
    // Delete buttons
    document.querySelectorAll('.delete-btn').forEach(btn => {
      btn.onclick = async (e) => {
        const index = parseInt(btn.dataset.index);
        const path = btn.dataset.path;
        if (confirm(`Delete this clip?\n${path.split(/[\\\\/]/).pop()}`)) {
          // Remove from state
          window.appState.clips.splice(index, 1);
          // Try to delete file via IPC (if exposed)
          if (window.electronAPI && window.electronAPI.deleteFile) {
            await window.electronAPI.deleteFile(path);
          }
          this.updateClips();
        }
      };
    });
    
    // Open folder buttons
    document.querySelectorAll('.open-folder-btn').forEach(btn => {
      btn.onclick = () => {
        const path = btn.dataset.path;
        if (window.electronAPI && window.electronAPI.showItemInFolder) {
          window.electronAPI.showItemInFolder(path);
        } else {
          // Fallback: copy path to clipboard
          navigator.clipboard.writeText(path);
          alert('Path copied to clipboard:\n' + path);
        }
      };
    });
    
    // Select All button
    const selectAllBtn = document.querySelector('button.btn-secondary');
    if (selectAllBtn && selectAllBtn.textContent.includes('Select')) {
      selectAllBtn.onclick = () => {
        const checkboxes = document.querySelectorAll('.clip-checkbox');
        const allChecked = Array.from(checkboxes).every(cb => cb.checked);
        checkboxes.forEach(cb => cb.checked = !allChecked);
        selectAllBtn.textContent = allChecked ? 'Select All' : 'Deselect All';
      };
    }
    
    // Filename input focus/blur for rename
    document.querySelectorAll('.clip-filename').forEach(input => {
      input.onfocus = () => {
        const renameBtn = input.parentElement.querySelector('.rename-btn');
        if (renameBtn) renameBtn.classList.remove('hidden');
      };
      input.onblur = () => {
        setTimeout(() => {
          const renameBtn = input.parentElement.querySelector('.rename-btn');
          if (renameBtn) renameBtn.classList.add('hidden');
        }, 200);
      };
    });
  }

  updateStats() {
    // Update global badges or sidebar stats if they exist
    const statusBadge = document.querySelector('.status-badge');
    if (statusBadge) {
      if (window.appState.isProcessing) {
        statusBadge.textContent = "RUNNING";
        statusBadge.className = "status-badge status-running";
      } else {
        statusBadge.textContent = "IDLE";
        statusBadge.className = "status-badge status-idle";
      }
    }
  }


  // --- USER ACTIONS ---

  initNewProjectPage() {
    console.log('[UI] Initializing New Project Page...');
    
    // Restore previously saved form data
    this.restoreNewProjectForm();
    
    // Dynamic Input Toggle Logic
    const radioContainer = document.querySelector('.input-type-toggle');
    if (!radioContainer) {
      console.warn('[UI] Radio container not found');
    }

    // Using event delegation or direct bindings if elements exist
    const youtubeInputDiv = document.getElementById('input-youtube');
    const localInputDiv = document.getElementById('input-local');

    document.querySelectorAll('input[name="input-type"]').forEach(radio => {
      radio.onchange = (e) => {
        if (e.target.value === 'youtube') {
          if (youtubeInputDiv) youtubeInputDiv.classList.remove('hidden');
          if (localInputDiv) localInputDiv.classList.add('hidden');
        } else {
          if (youtubeInputDiv) youtubeInputDiv.classList.add('hidden');
          if (localInputDiv) localInputDiv.classList.remove('hidden');
        }
        this.saveNewProjectForm(); // Auto-save on change
      };
    });

    // File Browse
    const browseFileBtn = document.getElementById('btn-browse-file');
    if (browseFileBtn) {
      browseFileBtn.onclick = async () => {
        const result = await window.electronAPI.selectFile();
        if (result && result.filePath) {
          document.getElementById('local-file-path').value = result.filePath;
          this.showLocalVideoThumbnail(result.filePath);
          this.saveNewProjectForm();
        }
      };
    } else {
      console.warn('[UI] Browse file button not found');
    }

    // Paste YouTube URL
    const pasteUrlBtn = document.getElementById('btn-paste-url');
    if (pasteUrlBtn) {
      pasteUrlBtn.onclick = async () => {
        try {
          const text = await navigator.clipboard.readText();
          if (text) {
            document.getElementById('youtube-url').value = text;
            this.showYouTubeThumbnail(text);
            this.saveNewProjectForm();
          }
        } catch (err) {
          console.error('Failed to read clipboard contents: ', err);
        }
      };
    }
    
    // YouTube URL input change listener
    const youtubeUrlInput = document.getElementById('youtube-url');
    if (youtubeUrlInput) {
      let debounceTimer;
      youtubeUrlInput.oninput = (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          this.showYouTubeThumbnail(e.target.value);
          this.saveNewProjectForm();
        }, 500);
      };
    }
    
    // Auto-save on all input changes
    ['project-name', 'max-clips', 'clip-duration', 'aspect-ratio', 'quality-preset'].forEach(id => {
      const elem = document.getElementById(id);
      if (elem) {
        elem.addEventListener('input', () => this.saveNewProjectForm());
        elem.addEventListener('change', () => this.saveNewProjectForm());
      }
    });

    // Sliders
    this.bindSlider('max-clips', 'max-clips-val', '');
    this.bindDiscreteSlider('clip-duration', 'clip-duration-val', [10, 30, 60], 's');

    // Start Button
    const startBtn = document.getElementById('startProcessingBtn');
    if (startBtn) {
      console.log('[UI] Start button found, binding onclick');
      startBtn.onclick = () => {
        console.log('[UI] Start Processing clicked!');
        this.startProcessing();
      };
    } else {
      console.error('[UI] ❌ START BUTTON NOT FOUND! ID: startProcessingBtn');
    }
    
    console.log('[UI] New Project Page initialized successfully');
  }
  
  // Debug helper - Call from console: window.uiController.testStartButton()
  testStartButton() {
    console.log('=== TESTING START BUTTON ===');
    const btn = document.getElementById('startProcessingBtn');
    console.log('Button element:', btn);
    console.log('Button onclick:', btn?.onclick);
    console.log('UIController exists:', !!window.uiController);
    console.log('startProcessing method:', typeof this.startProcessing);
    
    if (btn) {
      console.log('✅ Button found!');
      console.log('Triggering click...');
      btn.click();
    } else {
      console.error('❌ Button NOT found!');
    }
  }
  
  saveNewProjectForm() {
    const formData = {
      inputType: document.querySelector('input[name="input-type"]:checked')?.value || 'local',
      youtubeUrl: document.getElementById('youtube-url')?.value || '',
      localFilePath: document.getElementById('local-file-path')?.value || '',
      projectName: document.getElementById('project-name')?.value || '',
      maxClips: document.getElementById('max-clips')?.value || '5',
      clipDuration: document.getElementById('clip-duration')?.value || '1',
      aspectRatio: document.getElementById('aspect-ratio')?.value || '9:16',
      quality: document.getElementById('quality-preset')?.value || 'balanced'
    };
    
    localStorage.setItem('newProjectFormData', JSON.stringify(formData));
    console.log('[UI] Form data saved to localStorage');
  }
  
  restoreNewProjectForm() {
    const savedData = localStorage.getItem('newProjectFormData');
    if (!savedData) return;
    
    try {
      const formData = JSON.parse(savedData);
      console.log('[UI] Restoring form data:', formData);
      
      // Restore input type
      const radioBtn = document.querySelector(`input[name="input-type"][value="${formData.inputType}"]`);
      if (radioBtn) {
        radioBtn.checked = true;
        // Trigger change to show/hide correct section
        radioBtn.dispatchEvent(new Event('change'));
      }
      
      // Restore values
      const fields = {
        'youtube-url': formData.youtubeUrl,
        'local-file-path': formData.localFilePath,
        'project-name': formData.projectName,
        'max-clips': formData.maxClips,
        'clip-duration': formData.clipDuration,
        'aspect-ratio': formData.aspectRatio,
        'quality-preset': formData.quality
      };
      
      Object.entries(fields).forEach(([id, value]) => {
        const elem = document.getElementById(id);
        if (elem && value) {
          elem.value = value;
        }
      });
      
      console.log('[UI] Form data restored successfully');
    } catch (e) {
      console.error('[UI] Failed to restore form data:', e);
    }
  }

  bindSlider(inputId, valId, suffix) {
    const input = document.getElementById(inputId);
    const val = document.getElementById(valId);
    if (input && val) {
      input.oninput = (e) => val.textContent = e.target.value + suffix;
    }
  }

  bindDiscreteSlider(inputId, valId, values, suffix) {
    const input = document.getElementById(inputId);
    const val = document.getElementById(valId);
    if (input && val) {
      input.oninput = (e) => {
        val.textContent = values[e.target.value] + suffix;
      };
    }
  }

  async startProcessing() {
    console.log('[UI] ▶️ Start Processing initiated');
    
    // Validate
    const inputTypeRadio = document.querySelector('input[name="input-type"]:checked');
    if (!inputTypeRadio) {
      console.error('[UI] No input type selected');
      return alert("Please select input type (YouTube or Local)");
    }
    
    const inputType = inputTypeRadio.value;
    console.log('[UI] Input type:', inputType);
    
    let input = "";

    if (inputType === 'youtube') {
      const youtubeInput = document.getElementById('youtube-url');
      if (!youtubeInput) {
        console.error('[UI] YouTube URL input not found');
        return alert("YouTube URL input field not found");
      }
      input = youtubeInput.value.trim();
      console.log('[UI] YouTube URL:', input);
      
      if (!input) {
        return alert("Enter YouTube URL");
      }
      if (!input.startsWith('http')) {
        return alert("Invalid YouTube URL - must start with http");
      }
    } else {
      const localInput = document.getElementById('local-file-path');
      if (!localInput) {
        console.error('[UI] Local file path input not found');
        return alert("Local file input field not found");
      }
      input = localInput.value.trim();
      console.log('[UI] Local file:', input);
      
      if (!input) {
        return alert("Select a video file");
      }
    }

    // Always use default output folder: Downloads/AutoClip
    let output;
    if (window.electronAPI && window.electronAPI.getDownloadsPath) {
      output = await window.electronAPI.getDownloadsPath();
      output = output + '/AutoClip';
      console.log('[UI] Using output folder:', output);
    } else {
      // Fallback if API not available
      output = '~/Downloads/AutoClip';
      console.log('[UI] Using fallback output:', output);
    }

    const maxClipsInput = document.getElementById('max-clips');
    const maxClips = maxClipsInput ? maxClipsInput.value : '5';
    console.log('[UI] Max clips:', maxClips);

    // Decode Duration
    const durationSlider = document.getElementById('clip-duration');
    const durationIndex = durationSlider ? durationSlider.value : '1';
    const durationValues = [10, 30, 60];
    const duration = durationValues[durationIndex];
    console.log('[UI] Clip duration:', duration);

    // Project Name Handling
    const projectNameInput = document.getElementById('project-name');
    const projectName = projectNameInput ? projectNameInput.value.trim() : "Untitled Project";
    console.log('[UI] Project name:', projectName);

    // Aspect Ratio
    const aspectSelect = document.getElementById('aspect-ratio');
    const aspect = aspectSelect ? aspectSelect.value : '9:16';
    const enableCrop = aspect !== '16:9';
    console.log('[UI] Aspect:', aspect, 'Crop enabled:', enableCrop);

    // Quality Preset
    const qualitySelect = document.getElementById('quality-preset');
    const qualityPreset = qualitySelect ? qualitySelect.value : 'balanced';
    console.log('[UI] Quality:', qualityPreset);

    // 1. Create Project Record immediately
    const newProject = this.createProject({
      name: projectName || (inputType === 'local' ? input.split(/[\\\/]/).pop() : "YouTube Video"),
      type: inputType === 'local' ? "Local Video" : "YouTube",
      totalClips: parseInt(maxClips)
    });
    console.log('[UI] Project created with ID:', newProject.id);

    // Build logic payload
    const payload = {
      input,
      inputType,
      output,
      maxClips: parseInt(maxClips),
      clipDuration: parseInt(duration),
      projectName: projectName || "Untitled",
      enableCrop: enableCrop,
      aspect: aspect,
      quality: qualityPreset,
      subtitle: "tiktok",
      projectId: newProject.id
    };

    console.log('[UI] 📦 Payload to engine:', JSON.stringify(payload, null, 2));

    if (window.appState && window.appState.isProcessing) {
        console.log("[UI] Engine is busy. Adding to pending queue.");
        this.pendingQueue.push({
            project: newProject,
            payload: payload
        });
        
        newProject.status = 'pending';
        this.saveProjects();
        alert(`Project "${projectName}" added to queue! It will start automatically.`);
        
        window.router.navigate('dashboard');
        return;
    }

    // Start immediately
    this.activeProjectId = newProject.id;
    
    const jobIndex = this.jobs.findIndex(j => j.id === newProject.id);
    if (jobIndex !== -1) {
        this.jobs[jobIndex].status = 'processing';
        this.saveProjects();
    }

    console.log('[UI] 🚀 Calling engine with payload...');
    try {
      await window.electronAPI.startEngine(payload);
      console.log('[UI] ✅ Engine started successfully');
      
      // Clear saved form data after successful start
      localStorage.removeItem('newProjectFormData');
      console.log('[UI] Form data cleared');
      
      // Navigate to dashboard
      setTimeout(() => {
        window.router.navigate('dashboard');
      }, 500);
    } catch (error) {
      console.error('[UI] ❌ Error starting engine:', error);
      alert('Failed to start processing: ' + error.message);
    }
  }

  async stopEngine() {
    await window.electronAPI.stopEngine();
    // State updates via IPC
  }


  // --- HELPERS ---
  setText(selector, text) {
    const el = document.querySelector(selector);
    if (el) el.textContent = text;
  }

  getStepDisplayName(step) {
    if (!step) return '';
    const map = {
      'resolving_input': 'Resolving Input...',
      'downloading': 'Downloading Video...',
      'extracting_audio': 'Extracting Audio...',
      'transcribing': 'Transcribing Audio (AI)...',
      'generating_subtitles': 'Generating Subtitles...',
      'detecting_highlights': 'Analyzing Highlights...',
      'detecting_faces': 'Analyzing Faces...',
      'creating_clips': 'Rendering Clips...',
      'cropping': 'Smart Cropping (16:9)...'
    };
    return map[step] || step.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  }

  getSubStepInfo(data) {
    if (data.step === 'downloading' && data.percent < 100) return `Speed: ${data.title ? 'Finding best format...' : 'Optimizing download...'}`;
    if (data.step === 'transcribing') return data.language ? `Detected Language: ${data.language}` : 'Running Whisper Model...';
    if (data.step === 'creating_clips' && data.current_clip) return `Rendering Clip ${data.current_clip} of ${data.total_clips}`;
    if (data.step === 'cropping') return 'Resizing to Vertical Format...';
    return '';
  }

  // --- CHART ANIMATION (OPTIONAL) ---
  simulateSystemStats() {
    if (this.sysStatsInterval) return;
    this.sysStatsInterval = setInterval(() => {
      // Simulate fluctuation
      const cpu = Math.floor(Math.random() * (60 - 20 + 1) + 20); // 20-60%
      const gpu = Math.floor(Math.random() * (90 - 40 + 1) + 40); // 40-90%
      
      this.setText('#stat-cpu-val', cpu + '%');
      this.setText('#stat-gpu-val', gpu + '%');
    }, 2000);
  }

  // --- STATS & HISTORY ---
  addToHistory(jobData) {
    const historyItem = {
      id: Date.now().toString(),
      date: new Date().toISOString(),
      name: jobData.name || "Untitled Project",
      input: jobData.input,
      status: jobData.status, // 'completed' | 'failed'
      clipsCount: jobData.clipsCount || 0,
      totalDuration: jobData.totalDuration || 0,
      outputDir: jobData.outputDir,
      thumbnail: jobData.thumbnail,
      type: jobData.type || 'local', // 'youtube' | 'local'
      error: jobData.error
    };

    // Add to start of array
    this.history.unshift(historyItem);
    
    // Limit history size (e.g. 50 items)
    if (this.history.length > 50) {
      this.history.pop();
    }

    localStorage.setItem('autoclip_history', JSON.stringify(this.history));
    this.updateStatsHelper(historyItem);
    
    // If on history/analytics page, refresh
    if (window.router.currentPage === 'history') this.updateHistoryPage();
    if (window.router.currentPage === 'analytics') this.updateAnalyticsPage();
  }

  updateStatsHelper(item) {
    if (item.status === 'completed') {
      this.stats.successCount++;
      this.stats.totalClips += item.clipsCount;
      this.stats.totalTime += parseFloat(item.totalDuration) || 0;
      // Rough validation: assume 5MB per clip if not provided
      this.stats.storageUsed += (item.clipsCount * 5); 
    } else {
      this.stats.failCount++;
    }
    
    localStorage.setItem('autoclip_stats', JSON.stringify(this.stats));
  }
  
  updateAnalyticsPage() {
    // Only update if elements exist
    if (!document.getElementById('stat-total-clips')) return;
    
    // Update Stats Cards
    this.setText('#stat-total-clips', this.stats.totalClips);
    
    // Format duration
    const hrs = Math.floor(this.stats.totalTime / 3600);
    const mins = Math.floor((this.stats.totalTime % 3600) / 60);
    this.setText('#stat-total-time', hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`);
    
    // Format storage
    const storageMB = this.stats.storageUsed;
    this.setText('#stat-storage', storageMB > 1000 ? `${(storageMB/1024).toFixed(1)} GB` : `${storageMB.toFixed(0)} MB`);
    
    // Success rate
    const totalJobs = this.stats.successCount + this.stats.failCount;
    const rate = totalJobs > 0 ? Math.round((this.stats.successCount / totalJobs) * 100) : 100;
    this.setText('#stat-success', `${rate}%`);
    
    // Update Recent Activity List
    const activityContainer = document.getElementById('recent-activity');
    if (activityContainer) {
      if (this.history.length === 0) {
        activityContainer.innerHTML = '<div class="text-sm text-gray-500 italic">No activity yet</div>';
      } else {
        activityContainer.innerHTML = this.history.slice(0, 5).map(item => `
          <div class="flex items-center gap-4 p-3 bg-gray-800/50 rounded-lg">
            <div class="w-10 h-10 rounded-lg ${item.status === 'completed' ? 'bg-green-500/20' : 'bg-red-500/20'} flex items-center justify-center">
              <svg class="w-5 h-5 ${item.status === 'completed' ? 'text-green-400' : 'text-red-400'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                ${item.status === 'completed' 
                  ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>'
                  : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>'}
              </svg>
            </div>
            <div class="flex-1">
              <div class="text-sm font-medium">${item.name}</div>
              <div class="text-xs text-gray-500">${item.clipsCount} clips • ${new Date(item.date).toLocaleDateString()}</div>
            </div>
            <span class="text-xs px-2 py-1 rounded ${item.status === 'completed' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'} border ${item.status === 'completed' ? 'border-green-500/20' : 'border-red-500/20'} uppercase">${item.status}</span>
          </div>
        `).join('');
      }
    }
  }

  updateHistoryPage() {
    const container = document.getElementById('history-container');
    const searchInput = document.getElementById('history-search');
    
    if (!container) return;
    
    if (this.history.length === 0) {
      container.innerHTML = `
        <div class="glass-card p-10 text-center">
          <svg class="w-16 h-16 mx-auto mb-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path>
          </svg>
          <div class="text-gray-400">No history yet</div>
          <p class="text-sm text-gray-500 mt-1">Your processed projects will appear here</p>
        </div>`;
      return;
    }

    const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
    const filteredHistory = this.history.filter(item => 
      item.name.toLowerCase().includes(searchTerm) || 
      item.input.toLowerCase().includes(searchTerm)
    );

    container.innerHTML = filteredHistory.map(item => {
      const thumbnailHtml = this.getQueueThumbnailHtml(item.input);
      const isCompleted = item.status === 'completed';
      
      return `
        <div class="glass-card p-4 hover:border-blue-500/30 transition-all cursor-pointer group">
            <div class="flex gap-4">
              <!-- Thumbnail -->
              <div class="w-32 h-20 rounded-lg overflow-hidden bg-gray-900 flex-shrink-0">
                ${thumbnailHtml}
              </div>
              
              <!-- Content -->
              <div class="flex-1 min-w-0">
                <div class="flex justify-between items-start mb-1">
                  <div>
                    <div class="text-sm font-medium text-white">${item.name}</div>
                    <div class="text-xs text-gray-500 truncate max-w-md" title="${item.input}">${item.input}</div>
                  </div>
                  <span class="text-xs px-2 py-1 rounded ${isCompleted ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'} uppercase">${item.status}</span>
                </div>
                
                <div class="flex items-center gap-4 mt-2 text-xs text-gray-500">
                  <span class="flex items-center gap-1">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                    ${new Date(item.date).toLocaleDateString()}
                  </span>
                  ${isCompleted ? `
                  <span class="flex items-center gap-1">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path></svg>
                    ${item.clipsCount} clips
                  </span>
                  ` : `
                  <span class="flex items-center gap-1 text-red-400">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    ${item.error || 'Failed'}
                  </span>
                  `}
                </div>
              </div>
              
              <!-- Actions -->
              <div class="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                ${isCompleted ? `
                <button class="p-2 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors" title="Open Folder" onclick="window.electronAPI.showItemInFolder('${item.outputDir.replace(/\\/g, '\\\\')}')">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 19a2 2 0 01-2-2V7a2 2 0 012-2h4l2 2h4a2 2 0 012 2v1M5 19h14a2 2 0 002-2v-5a2 2 0 00-2-2H9a2 2 0 00-2 2v5a2 2 0 01-2 2z"></path></svg>
                </button>` : ''}
              </div>
            </div>
          </div>
      `;
    }).join('');
    
    // Bind search
    if (searchInput && !searchInput.dataset.listener) {
      searchInput.addEventListener('input', () => this.updateHistoryPage());
      searchInput.dataset.listener = 'true';
    }
  }

  // --- THUMBNAIL HELPERS ---
  showYouTubeThumbnail(url) {
    const previewContainer = document.getElementById('thumbnail-preview');
    const thumbnailImg = document.getElementById('thumbnail-img');
    const thumbnailVideo = document.getElementById('thumbnail-video');
    const placeholder = document.getElementById('thumbnail-placeholder');
    const loading = document.getElementById('thumbnail-loading');
    
    if (!previewContainer || !thumbnailImg) return;
    
    // Extract video ID from YouTube URL
    const videoId = this.extractYouTubeVideoId(url);
    
    if (!videoId) {
      // Invalid URL, hide preview
      previewContainer.classList.add('hidden');
      return;
    }
    
    // Show container and loading
    previewContainer.classList.remove('hidden');
    loading.classList.remove('hidden');
    placeholder.classList.add('hidden');
    thumbnailImg.classList.add('hidden');
    thumbnailVideo.classList.add('hidden');
    
    // Try to load YouTube thumbnail
    const thumbnailUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
    
    thumbnailImg.onload = () => {
      loading.classList.add('hidden');
      thumbnailImg.classList.remove('hidden');
    };
    
    thumbnailImg.onerror = () => {
      loading.classList.add('hidden');
      placeholder.classList.remove('hidden');
    };
    
    thumbnailImg.src = thumbnailUrl;
  }
  
  extractYouTubeVideoId(url) {
    if (!url) return null;
    
    // Handle various YouTube URL formats
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/
    ];
    
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    
    return null;
  }
  
  showLocalVideoThumbnail(filePath) {
    const previewContainer = document.getElementById('thumbnail-preview');
    const thumbnailImg = document.getElementById('thumbnail-img');
    const thumbnailVideo = document.getElementById('thumbnail-video');
    const placeholder = document.getElementById('thumbnail-placeholder');
    const loading = document.getElementById('thumbnail-loading');
    
    if (!previewContainer || !thumbnailVideo) return;
    
    // Show container and loading
    previewContainer.classList.remove('hidden');
    loading.classList.remove('hidden');
    placeholder.classList.add('hidden');
    thumbnailImg.classList.add('hidden');
    thumbnailVideo.classList.add('hidden');
    
    // Load video and capture first frame
    thumbnailVideo.src = `file://${filePath}`;
    thumbnailVideo.currentTime = 1; // Seek to 1 second
    
    thumbnailVideo.onloadeddata = () => {
      loading.classList.add('hidden');
      thumbnailVideo.classList.remove('hidden');
    };
    
    thumbnailVideo.onerror = () => {
      loading.classList.add('hidden');
      placeholder.classList.remove('hidden');
    };
  }
  
  getQueueThumbnailHtml(input) {
    if (!input) {
      return `<div class="w-full h-full flex items-center justify-center text-gray-600">
                <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path>
                </svg>
              </div>`;
    }
    
    // Check if YouTube URL
    const videoId = this.extractYouTubeVideoId(input);
    if (videoId) {
      return `<img src="https://img.youtube.com/vi/${videoId}/mqdefault.jpg" class="w-full h-full object-cover" alt="Thumbnail">`;
    }
    
    // Local file - use video element
    if (input.includes('/') || input.includes('\\')) {
      return `<video src="file://${input}" class="w-full h-full object-cover" muted preload="metadata"></video>`;
    }
    
    // Fallback placeholder
    return `<div class="w-full h-full flex items-center justify-center text-gray-600">
              <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path>
              </svg>
            </div>`;
  }

  // --- EXPORT PAGE LOGIC ---
  
  updateExportPage() {
      const container = document.getElementById('export-clips-list');
      if (!container) return;
      
      this.exportSelection = this.exportSelection || new Set();
      
      // If no clips, show empty state
      if (this.clipsFiles.length === 0) {
          container.innerHTML = `
            <div class="flex flex-col items-center justify-center h-full text-gray-500 py-10">
                <p>No clips available to export</p>
                <button class="mt-4 text-blue-400 hover:text-blue-300 text-sm" onclick="window.router.navigate('new-project')">Create clips first</button>
            </div>
          `;
          this.updateExportSummary();
          return;
      }
      
      container.innerHTML = this.clipsFiles.map(clip => {
          const isSelected = this.exportSelection.has(clip.path);
          return `
            <div class="flex items-center gap-3 p-2 rounded hover:bg-white/5 cursor-pointer transition-colors" onclick="window.uiController.toggleExportSelection('${clip.path.replace(/\\/g, '\\\\')}')">
                <div class="w-5 h-5 flex items-center justify-center rounded border ${isSelected ? 'bg-blue-500 border-blue-500' : 'border-gray-600'} transition-colors">
                    ${isSelected ? '<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>' : ''}
                </div>
                <div class="w-12 h-8 bg-gray-900 rounded overflow-hidden flex-shrink-0 relative">
                     <video src="file://${clip.path}" class="w-full h-full object-cover"></video>
                </div>
                <div class="flex-1 min-w-0">
                    <div class="text-xs font-medium text-white truncate">${clip.name}</div>
                    <div class="text-[10px] text-gray-500">${(clip.size / (1024*1024)).toFixed(1)} MB</div>
                </div>
            </div>
          `;
      }).join('');
      
      this.updateExportSummary();
  }
  
  toggleExportSelection(path) {
      this.exportSelection = this.exportSelection || new Set();
      if (this.exportSelection.has(path)) {
          this.exportSelection.delete(path);
      } else {
          this.exportSelection.add(path);
      }
      // Re-render to update checkboxes state
      this.updateExportPage();
  }
  
  selectAllExport() {
      this.exportSelection = this.exportSelection || new Set();
      if (this.exportSelection.size === this.clipsFiles.length && this.clipsFiles.length > 0) {
          this.exportSelection.clear();
      } else {
          this.clipsFiles.forEach(clip => this.exportSelection.add(clip.path));
      }
      this.updateExportPage();
  }
  
  updateExportSummary() {
      const countEl = document.getElementById('export-count');
      const sizeEl = document.getElementById('export-size');
      const btn = document.getElementById('btn-run-export');
      
      if (!this.exportSelection) return;
      
      const count = this.exportSelection.size;
      let size = 0;
      this.clipsFiles.forEach(c => {
          if (this.exportSelection.has(c.path)) size += (c.size || 0);
      });
      
      if (countEl) countEl.innerText = `${count} selected`;
      if (sizeEl) sizeEl.innerText = `~${(size / (1024*1024)).toFixed(1)} MB`;
      
      if (btn) {
          if (count === 0) {
              btn.disabled = true;
              btn.classList.add('opacity-50', 'cursor-not-allowed');
          } else {
              btn.disabled = false;
              btn.classList.remove('opacity-50', 'cursor-not-allowed');
          }
      }
  }
  
  async runExport() {
      if (!this.exportSelection || this.exportSelection.size === 0) return;
      
      const btn = document.getElementById('btn-run-export');
      if(btn) btn.innerText = "Selecting Folder...";
      
      // Select Destination
      const result = await window.electronAPI.selectFolder();
      if (!result || !result.folderPath) {
          if(btn) btn.innerText = "Export Selected";
          return;
      }
      
      if(btn) btn.innerText = "Exporting...";
      
      // Perform Copy
      try {
          const filesToExport = Array.from(this.exportSelection);
          const copyResult = await window.electronAPI.copyFiles({
              files: filesToExport,
              destination: result.folderPath
          });
          
          if (copyResult.success) {
              alert(`Successfully exported ${copyResult.count} clips!`);
          } else {
              alert(`Export failed: ${copyResult.error}`);
          }
      } catch (e) {
          alert(`Error during export: ${e.message}`);
      }
      
      if(btn) btn.innerText = "Export Selected";
  }

  // --- SETTINGS PAGE LOGIC ---
  
  updateSettingsPage() {
      // Appearance: Theme
      const currentTheme = localStorage.getItem('theme') || 'dark';
      const themeRadios = document.querySelectorAll('input[name="theme"]');
      themeRadios.forEach(radio => {
          if (radio.value === currentTheme) radio.checked = true;
          
          radio.onclick = (e) => {
              this.setTheme(e.target.value);
          }
      });

      // Language
      const currentLang = localStorage.getItem('language') || 'en';
      const langSelect = document.getElementById('language-select');
      if (langSelect) {
          langSelect.value = currentLang;
          langSelect.onchange = (e) => {
              this.setLanguage(e.target.value);
          }
      }
  }
  
  setTheme(theme) {
      localStorage.setItem('theme', theme);
      if (theme === 'light') {
          document.body.classList.add('light-mode');
      } else {
          document.body.classList.remove('light-mode');
      }
  }

  setLanguage(lang) {
      console.log('[i18n] Setting language to:', lang);
      localStorage.setItem('language', lang);
      console.log('[i18n] Saved to localStorage. Current value:', localStorage.getItem('language'));
      
      const t = this.translations[lang] || this.translations['en'];
      
      // Update elements with data-i18n attribute
      document.querySelectorAll('[data-i18n]').forEach(el => {
          const key = el.getAttribute('data-i18n');
          if (t[key]) {
              if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                  el.placeholder = t[key];
              } else {
                  el.innerText = t[key]; 
              }
          }
      });

      // Sidebar Translation - Use specific icon classes for reliability
      this.translateSidebarItem('.icon-dashboard', t["sidebar.dashboard"]);
      this.translateSidebarItem('.icon-new-project', t["sidebar.new_project"]);
      this.translateSidebarItem('.icon-queue', t["sidebar.queue"]);
      this.translateSidebarItem('.icon-clips', t["sidebar.clips"]);
      this.translateSidebarItem('.icon-analytics', t["sidebar.analytics"]);
      this.translateSidebarItem('.icon-history', t["sidebar.history"]);
      this.translateSidebarItem('.icon-export', t["sidebar.export"]);
      this.translateSidebarItem('.icon-logs', t["sidebar.logs"]);
      this.translateSidebarItem('.icon-settings', t["sidebar.settings"]);
      this.translateSidebarItem('.icon-help', t["sidebar.help"]);
      
      // Update dynamic elements
      this.updateDynamicElements(t);
      
      console.log('[i18n] Language applied:', lang);
  }
  
  translateSidebarItem(iconClass, text) {
      const item = document.querySelector(iconClass);
      if (item) {
          const span = item.querySelector('span');
          if (span && text) {
              span.innerText = text;
          }
      }
  }
  
  updateDynamicElements(t) {
      // Helper for specific dynamic elements if needed
      const processBtn = document.getElementById('btn-process');
      if (processBtn && processBtn.innerText.includes("Processing")) { 
          // Don't override if currently processing
          return;
      }
      if (processBtn) {
          processBtn.innerText = t["new_project.button"] || "Start Processing";
      }
  }
}

// Initialize
window.uiController = new UIController();

// Define Translations
window.uiController.translations = {
  en: {
    // Sidebar
    "sidebar.dashboard": "Dashboard",
    "sidebar.new_project": "New Project",
    "sidebar.queue": "Queue",
    "sidebar.clips": "Clips",
    "sidebar.analytics": "Analytics",
    "sidebar.history": "History",
    "sidebar.export": "Export",
    "sidebar.logs": "Logs",
    "sidebar.settings": "Settings",
    "sidebar.help": "Help",
    
    // Dashboard
    "dashboard.title": "Dashboard",
    "dashboard.idle": "Idle",
    "dashboard.start": "Start Processing",
    "dashboard.stats.active": "Active Jobs",
    "dashboard.stats.queue": "In Queue",
    "dashboard.stats.completed": "Completed",
    "dashboard.stats.errors": "Errors",
    "dashboard.stats.clips": "Total Clips",
    "dashboard.stats.hours": "Time Saved",
    "dashboard.queue_title": "Processing Queue",
    "dashboard.no_jobs": "No active jobs running",
    "dashboard.recent": "Recent Projects",
    
    // New Project
    "new_project.title": "New Project",
    "new_project.subtitle": "Process video content into shorts",
    "new_project.details": "Project Details",
    "new_project.source": "Video Source",
    "new_project.youtube_label": "YouTube URL",
    "new_project.youtube_placeholder": "Paste YouTube link here...",
    "new_project.local_label": "Or upload local file",
    "new_project.browse": "Browse Files",
    "new_project.drag": "Drag & drop video file here",
    "new_project.settings_title": "Processing Settings",
    "new_project.button": "Start Processing",
    
    // History & Clips
    "history.title": "Project History",
    "clips.title": "Clips Library",
    "common.open_folder": "Show in Folder",
    "common.delete": "Delete",
    "common.no_data": "No item found",
    
    // Export
    "export.title": "Export Hub",
    "export.subtitle": "Batch export and share your clips",
    "export.format": "Export Format",
    "export.quality": "Quality Settings",
    "export.clips_label": "Clips to Export",
    "export.summary": "Export Summary",
    "export.btn_export": "Export Selected",
    "export.share": "Quick Share (Open Browser)",
    
    // Settings
    "settings.title": "Settings",
    "settings.appearance": "Appearance",
    "settings.theme": "Theme",
    "settings.language": "Language",
    "settings.app_language": "App Language",
    "settings.performance": "Performance",
    "settings.performance_mode": "Performance Mode",
    
    // Help
    "help.title": "Help & Support",
    "help.subtitle": "Guides and documentation"
  },
  
  id: {
    // Sidebar
    "sidebar.dashboard": "Dasbor",
    "sidebar.new_project": "Proyek Baru",
    "sidebar.queue": "Antrean",
    "sidebar.clips": "Klip Video",
    "sidebar.analytics": "Analitik",
    "sidebar.history": "Riwayat",
    "sidebar.export": "Ekspor",
    "sidebar.logs": "Log Sistem",
    "sidebar.settings": "Pengaturan",
    "sidebar.help": "Bantuan",
    
    // Dashboard
    "dashboard.title": "Dasbor",
    "dashboard.idle": "Menganggur",
    "dashboard.start": "Mulai Proses",
    "dashboard.stats.active": "Tugas Aktif",
    "dashboard.stats.queue": "Dalam Antrean",
    "dashboard.stats.completed": "Selesai",
    "dashboard.stats.errors": "Kesalahan",
    "dashboard.stats.clips": "Total Klip",
    "dashboard.stats.hours": "Waktu Hemat",
    "dashboard.queue_title": "Antrean Proses",
    "dashboard.no_jobs": "Tidak ada tugas aktif",
    "dashboard.recent": "Proyek Terbaru",
    
    // New Project
    "new_project.title": "Proyek Baru",
    "new_project.subtitle": "Proses video menjadi video pendek",
    "new_project.details": "Detail Proyek",
    "new_project.source": "Sumber Video",
    "new_project.youtube_label": "URL YouTube",
    "new_project.youtube_placeholder": "Tempel link YouTube di sini...",
    "new_project.local_label": "Atau unggah file lokal",
    "new_project.browse": "Pilih File",
    "new_project.drag": "Tarik & lepas file video di sini",
    "new_project.settings_title": "Pengaturan Proses",
    "new_project.button": "Mulai Proses",
    
    // History & Clips
    "history.title": "Riwayat Proyek",
    "clips.title": "Pustaka Klip",
    "common.open_folder": "Buka Folder",
    "common.delete": "Hapus",
    "common.no_data": "Tidak ada item",
    
    // Export
    "export.title": "Pusat Ekspor",
    "export.subtitle": "Ekspor dan bagikan klip Anda",
    "export.format": "Format Ekspor",
    "export.quality": "Pengaturan Kualitas",
    "export.clips_label": "Klip untuk Diekspor",
    "export.summary": "Ringkasan Ekspor",
    "export.btn_export": "Ekspor Terpilih",
    "export.share": "Bagikan Cepat (Buka Browser)",
    
    // Settings
    "settings.title": "Pengaturan",
    "settings.appearance": "Tampilan",
    "settings.theme": "Tema",
    "settings.language": "Bahasa",
    "settings.app_language": "Bahasa Aplikasi",
    "settings.performance": "Performa",
    "settings.performance_mode": "Mode Performa",
    
    // Help
    "help.title": "Bantuan & Dukungan",
    "help.subtitle": "Panduan dan dokumentasi"
  }
};

// Apply theme on load immediately
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'light') {
    document.body.classList.add('light-mode');
}

// Apply language on initial load (router will handle subsequent navigations)
// Language persistence is now handled in router.js during navigation
const initialLang = localStorage.getItem('language') || 'en';
console.log('[i18n] Initial language from localStorage:', initialLang);
