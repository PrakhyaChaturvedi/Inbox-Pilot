import { useEffect, useMemo, useState } from 'react';
import './App.css';

const TABS = [
  { id: 'all', label: 'All Mail', icon: '📬' },
  { id: 'actions', label: 'Action Center', icon: '✅' },
  { id: 'urgent', label: 'Urgent & Deadlines', icon: '⚡' },
  { id: 'important', label: 'Important', icon: '◈' },
  { id: 'human-review', label: 'Human Review', icon: '⚠️' },
  { id: 'routine', label: 'Routine', icon: '↩' },
  { id: 'promotional', label: 'Promotional', icon: '✉' },
  { id: 'digest', label: 'Executive Briefing', icon: '📋' },
  { id: 'settings', label: 'Settings', icon: '⚙️' }
];

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export default function App() {
  const [status, setStatus] = useState({ connected: false, email: '' });
  const [emails, setEmails] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [taskFilter, setTaskFilter] = useState('All'); // 'All' | 'Open' | 'Completed' | 'Snoozed'
  const [selectedId, setSelectedId] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState(null);
  const [isDemo, setIsDemo] = useState(false);
  const [digests, setDigests] = useState([]);
  const [activeDigest, setActiveDigest] = useState(null);

  // Feature 4: Feedback modal state
  const [feedbackCategory, setFeedbackCategory] = useState('');
  const [feedbackPriority, setFeedbackPriority] = useState(70);
  const [feedbackApplySender, setFeedbackApplySender] = useState(false);
  const [feedbackReason, setFeedbackReason] = useState('');

  const [settings, setSettings] = useState({
    aiProvider: 'rules',
    aiModel: 'gemini-1.5-flash',
    digestTime: '17:00',
    timeZone: 'UTC',
    userTone: 'Professional and concise',
    userSignature: '\n\nBest regards,\nInboxPilot User'
  });

  // Load initial backend status and settings
  async function loadInitialStatus() {
    try {
      const data = await api('/api/status');
      setStatus(data);
      if (data.settings) setSettings(data.settings);
      if (data.connected) {
        await loadEmails(false);
      } else {
        setIsDemo(true);
        await loadEmails(true);
      }
    } catch {
      setIsDemo(true);
      await loadEmails(true);
    }
  }

  // Load action center tasks
  async function loadTasks() {
    try {
      const res = await api('/api/tasks');
      setTasks(res.tasks || []);
    } catch (err) {
      console.warn('Failed to load tasks:', err.message);
    }
  }

  // Load emails (real Gmail or synthetic sample dataset)
  async function loadEmails(demo = isDemo) {
    setBusy(true);
    setAlert(null);
    try {
      const url = demo ? '/api/emails?demo=true' : '/api/emails?limit=40';
      const data = await api(url);
      setEmails(data.emails || []);
      if (data.emails && data.emails.length > 0) {
        setSelectedId((current) =>
          data.emails.some((e) => e.id === current) ? current : data.emails[0].id
        );
      }
      await loadTasks();
      setAlert({
        type: 'info',
        text: demo
          ? 'Displaying labeled synthetic sample dataset for evaluation and testing.'
          : `Fetched ${data.emails.length} emails from connected Gmail.`
      });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Load digest history
  async function loadDigests() {
    try {
      const res = await api('/api/digest/history');
      setDigests(res.digests || []);
      if (res.digests && res.digests.length > 0) {
        setActiveDigest(res.digests[0]);
      }
    } catch (err) {
      console.warn('Could not load digest history:', err.message);
    }
  }

  useEffect(() => {
    loadInitialStatus();
    loadDigests();
    const params = new URLSearchParams(window.location.search);
    if (params.get('connected')) {
      window.history.replaceState({}, '', '/');
      setIsDemo(false);
      loadEmails(false);
    }
  }, []);

  const selectedEmail = useMemo(
    () => emails.find((e) => e.id === selectedId) || emails[0] || null,
    [emails, selectedId]
  );

  useEffect(() => {
    if (selectedEmail) {
      setReplyText(selectedEmail.suggestedReply || '');
      setFeedbackCategory(selectedEmail.category || 'Important');
      setFeedbackPriority(selectedEmail.priorityScore || 70);
    }
  }, [selectedEmail?.id]);

  const filteredEmails = useMemo(() => {
    return emails.filter((e) => {
      let matchesTab = true;
      if (activeTab === 'urgent') matchesTab = e.category === 'Urgent';
      else if (activeTab === 'important') matchesTab = e.category === 'Important';
      else if (activeTab === 'human-review') matchesTab = e.category === 'Human review';
      else if (activeTab === 'routine') matchesTab = e.category === 'Routine';
      else if (activeTab === 'promotional') matchesTab = e.category === 'Promotional';

      if (!matchesTab) return false;

      if (!search.trim()) return true;
      const query = search.toLowerCase();
      return (
        (e.subject || '').toLowerCase().includes(query) ||
        (e.sender || '').toLowerCase().includes(query) ||
        (e.preview || '').toLowerCase().includes(query)
      );
    });
  }, [emails, activeTab, search]);

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'All') return tasks;
    return tasks.filter((t) => t.status === taskFilter);
  }, [tasks, taskFilter]);

  const counts = useMemo(() => ({
    total: emails.length,
    unread: emails.filter((e) => e.unread).length,
    urgent: emails.filter((e) => e.category === 'Urgent').length,
    humanReview: emails.filter((e) => e.category === 'Human review').length,
    important: emails.filter((e) => e.category === 'Important').length,
    routine: emails.filter((e) => e.category === 'Routine').length,
    promotional: emails.filter((e) => e.category === 'Promotional').length,
    openTasks: tasks.filter((t) => t.status === 'Open').length,
    deadlinesCount: emails.filter((e) => Boolean(e.deadline)).length
  }), [emails, tasks]);

  async function handleOpenEmail(email) {
    setSelectedId(email.id);
    if (email.unread) {
      try {
        await api('/api/mark-read', {
          method: 'POST',
          body: JSON.stringify({ id: email.id, isDemo })
        });
        setEmails((old) =>
          old.map((e) => (e.id === email.id ? { ...e, unread: false } : e))
        );
      } catch (err) {
        console.error('Mark read failed:', err.message);
      }
    }
  }

  async function handleArchive() {
    if (!selectedEmail) return;
    setBusy(true);
    try {
      await api('/api/archive', {
        method: 'POST',
        body: JSON.stringify({ id: selectedEmail.id, isDemo })
      });
      setEmails((old) => old.filter((e) => e.id !== selectedEmail.id));
      setAlert({ type: 'info', text: 'Email archived successfully.' });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDraft() {
    if (!selectedEmail || !replyText.trim()) {
      setAlert({ type: 'error', text: 'Please write a reply before saving draft.' });
      return;
    }
    setBusy(true);
    try {
      const res = await api('/api/drafts', {
        method: 'POST',
        body: JSON.stringify({
          to: selectedEmail.email,
          subject: selectedEmail.subject,
          body: replyText,
          threadId: selectedEmail.threadId,
          isDemo
        })
      });
      setAlert({ type: 'info', text: res.message || 'Draft saved in Gmail Drafts.' });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateReply() {
    if (!selectedEmail) return;
    setBusy(true);
    try {
      const res = await api('/api/generate-reply', {
        method: 'POST',
        body: JSON.stringify({ email: selectedEmail, isDemo })
      });
      setReplyText(res.reply);
      setAlert({ type: 'info', text: 'Generated fresh context-aware draft.' });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewAction(action, newCategory = null) {
    if (!selectedEmail) return;
    setBusy(true);
    try {
      const res = await api('/api/review-action', {
        method: 'POST',
        body: JSON.stringify({
          emailId: selectedEmail.id,
          action,
          newCategory
        })
      });

      setEmails((old) =>
        old.map((e) =>
          e.id === selectedEmail.id
            ? {
                ...e,
                reviewStatus: res.review.status,
                category: newCategory || e.category
              }
            : e
        )
      );

      setAlert({
        type: 'info',
        text: `Human review decision recorded: ${action.toUpperCase()}`
      });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Feature 2: Task status toggle (Complete / Snooze / Reopen)
  async function handleUpdateTask(taskId, newStatus) {
    try {
      const res = await api(`/api/tasks/${taskId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: newStatus })
      });
      setTasks((old) => old.map((t) => (t.id === taskId ? res.task : t)));
      setAlert({ type: 'info', text: `Task updated to ${newStatus}` });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    }
  }

  // Feature 4: Submit Personalization Feedback
  async function handleSubmitFeedback(e) {
    e.preventDefault();
    if (!selectedEmail) return;
    setBusy(true);
    try {
      const res = await api('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          emailId: selectedEmail.id,
          category: feedbackCategory,
          priorityScore: Number(feedbackPriority),
          reason: feedbackReason || 'User manual correction',
          applyToSender: feedbackApplySender,
          senderEmail: selectedEmail.email
        })
      });

      setEmails((old) =>
        old.map((e) =>
          e.id === selectedEmail.id
            ? {
                ...e,
                category: feedbackCategory,
                priorityScore: Number(feedbackPriority),
                preferenceApplied: `User rule applied (${feedbackCategory})`
              }
            : e
        )
      );

      setAlert({
        type: 'info',
        text: `Feedback saved! Personalization rule applied.${feedbackApplySender ? ' Future emails from sender will use this rule.' : ''}`
      });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateDigest(deliver = false) {
    setBusy(true);
    try {
      const res = await api('/api/digest/generate', {
        method: 'POST',
        body: JSON.stringify({ emails, isDemo, deliver })
      });
      setActiveDigest(res.digest);
      await loadDigests();
      setAlert({ type: 'info', text: res.message || 'Executive briefing generated successfully.' });
      setActiveTab('digest');
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    try {
      await api('/api/disconnect', { method: 'POST' });
      setStatus({ connected: false, email: '' });
      setIsDemo(true);
      await loadEmails(true);
      setAlert({ type: 'info', text: 'Disconnected Gmail session and cleared credentials.' });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify(settings)
      });
      setSettings(res.settings);
      setAlert({ type: 'info', text: 'User preferences and scheduling settings saved.' });
    } catch (err) {
      setAlert({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">✦</div>
          <span>InboxPilot</span>
        </div>

        <div className="account">
          <div className="avatar">
            {isDemo ? 'D' : status.connected ? (status.email[0] || 'G').toUpperCase() : 'U'}
          </div>
          <div className="account-copy">
            <b>{isDemo ? 'Demo Mode (Synthetic)' : status.connected ? 'Connected Gmail' : 'Offline'}</b>
            <small>{isDemo ? 'synthetic-inbox@pilot.local' : status.connected ? status.email : 'Not connected'}</small>
          </div>
        </div>

        <div className="eyebrow">NAVIGATION</div>
        <nav>
          {TABS.map((tab) => {
            let count = null;
            if (tab.id === 'all') count = counts.total;
            if (tab.id === 'actions') count = counts.openTasks;
            if (tab.id === 'urgent') count = counts.urgent;
            if (tab.id === 'human-review') count = counts.humanReview;
            if (tab.id === 'important') count = counts.important;
            if (tab.id === 'routine') count = counts.routine;
            if (tab.id === 'promotional') count = counts.promotional;

            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`nav-button ${activeTab === tab.id ? 'active' : ''}`}
              >
                <span>{tab.icon}</span>
                {tab.label}
                {count !== null && <span className="nav-badge">{count}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="demo-toggle-box">
            <label>
              <input
                type="checkbox"
                checked={isDemo}
                onChange={(e) => {
                  const val = e.target.checked;
                  setIsDemo(val);
                  loadEmails(val);
                }}
              />
              Demo Dataset Mode
            </label>
            <p>Switch between real Gmail API and synthetic interview demo data.</p>
          </div>

          <button
            className="disconnect-btn"
            onClick={handleDisconnect}
            disabled={!status.connected}
          >
            Disconnect Account
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <main className="main">
        {/* Topbar */}
        <header className="topbar">
          <div className="breadcrumb">
            Inbox <span>/</span> <b>{TABS.find((t) => t.id === activeTab)?.label}</b>
          </div>
          <div className="topbar-right">
            <div className="badge-status">
              <span className={`status-dot ${isDemo ? 'demo' : status.connected ? 'online' : ''}`} />
              {isDemo ? 'Demo Mode (Synthetic)' : status.connected ? 'Gmail Connected' : 'Disconnected'}
            </div>
          </div>
        </header>

        {/* Hero Banner & Stats Row: Displayed on primary dashboard views (All Mail, Priority, & Review Queues) */}
        {['all', 'urgent', 'important', 'human-review', 'routine', 'promotional'].includes(activeTab) && (
          <>
            <section className="hero-banner">
              <div>
                <h1>Intelligent Email Triage & Action Agent</h1>
                <p>Explainable priority scoring, Action Center task tracking, and verified draft delivery.</p>
              </div>
              <div className="hero-actions">
                {status.connected ? (
                  <button className="btn-primary" onClick={() => loadEmails(false)} disabled={busy}>
                    {busy ? 'Syncing…' : '↻ Sync Gmail'}
                  </button>
                ) : (
                  <a href="/auth/google" className="btn-primary">
                    Connect Gmail ↗
                  </a>
                )}
                <button className="btn-secondary" onClick={() => handleGenerateDigest(false)} disabled={busy || emails.length === 0}>
                  Generate Briefing Now
                </button>
              </div>
            </section>

            {/* Stats Row */}
            <section className="stats-grid">
              <div className="stat-card">
                <span>Total Emails</span>
                <b>{counts.total}</b>
              </div>
              <div className="stat-card">
                <span style={{ color: '#4f46e5' }}>Open Action Tasks</span>
                <b>{counts.openTasks}</b>
              </div>
              <div className="stat-card">
                <span style={{ color: '#dc2626' }}>Critical / Urgent</span>
                <b>{counts.urgent}</b>
              </div>
              <div className="stat-card">
                <span style={{ color: '#e11d48' }}>Flagged For Review</span>
                <b>{counts.humanReview}</b>
              </div>
            </section>
          </>
        )}

        {/* Banner Alerts */}
        {alert && (
          <div className={`banner-alert ${alert.type}`}>
            <span>{alert.text}</span>
            <button className="btn-secondary" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setAlert(null)}>
              Dismiss
            </button>
          </div>
        )}

        {/* VIEW 1: Action Center (Feature 2) */}
        {activeTab === 'actions' && (
          <div className="action-center-pane">
            <div className="pane-header">
              <div>
                <h2>Action Center</h2>
                <p style={{ fontSize: 13, color: '#64748b' }}>
                  Extracted tasks requiring follow-up, commitments, or immediate responses.
                </p>
              </div>
              <div className="task-filter-group">
                {['All', 'Open', 'Completed', 'Snoozed'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setTaskFilter(f)}
                    className={`btn-secondary ${taskFilter === f ? 'active-filter' : ''}`}
                    style={{ fontSize: 12, padding: '4px 12px' }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="task-list">
              {filteredTasks.map((t) => (
                <div key={t.id} className={`task-card ${t.status.toLowerCase()}`}>
                  <div className="task-card-main">
                    <div className="task-title-row">
                      <b>{t.subject}</b>
                      <span className={`task-badge ${t.status.toLowerCase()}`}>{t.status}</span>
                    </div>
                    <p className="task-desc">{t.description}</p>
                    <div className="task-meta-row">
                      <span>Sender: <b>{t.sender}</b></span>
                      <span>Next Step: <b>{t.suggestedStep}</b></span>
                      <span style={{ color: t.deadline !== 'No deadline detected' ? '#dc2626' : '#64748b' }}>
                        Deadline: <b>{t.deadline}</b>
                      </span>
                    </div>
                  </div>
                  <div className="task-actions-col">
                    {t.status !== 'Completed' && (
                      <button
                        className="btn-action"
                        style={{ background: '#10b981', color: '#fff' }}
                        onClick={() => handleUpdateTask(t.id, 'Completed')}
                      >
                        ✓ Mark Complete
                      </button>
                    )}
                    {t.status === 'Open' && (
                      <button
                        className="btn-secondary"
                        style={{ fontSize: 11 }}
                        onClick={() => handleUpdateTask(t.id, 'Snoozed')}
                      >
                        ⏰ Snooze
                      </button>
                    )}
                    {t.status !== 'Open' && (
                      <button
                        className="btn-secondary"
                        style={{ fontSize: 11 }}
                        onClick={() => handleUpdateTask(t.id, 'Open')}
                      >
                        ↺ Reopen
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {filteredTasks.length === 0 && (
                <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
                  No tasks matching the selected filter.
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 2: Smart Inbox / Queues */}
        {['all', 'urgent', 'important', 'human-review', 'routine', 'promotional'].includes(activeTab) && (
          <div className="workspace-grid">
            {/* Left Column: Email List */}
            <div className="inbox-pane">
              <div className="pane-header">
                <h2>{TABS.find((t) => t.id === activeTab)?.label}</h2>
                <span className="badge">{filteredEmails.length} messages</span>
              </div>
              <div className="search-bar">
                <span>🔍</span>
                <input
                  type="text"
                  placeholder="Search sender, subject, or keywords…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="email-list">
                {filteredEmails.map((email) => {
                  const isSelected = selectedEmail?.id === email.id;
                  const catClass = (email.category || 'routine').toLowerCase().replace(/\s+/g, '-');

                  return (
                    <div
                      key={email.id}
                      className={`email-item ${isSelected ? 'selected' : ''} ${email.unread ? 'unread' : ''}`}
                      onClick={() => handleOpenEmail(email)}
                    >
                      <div className="avatar">
                        {(email.sender || '?')[0].toUpperCase()}
                      </div>
                      <div className="email-content">
                        <div className="email-header-line">
                          <span className="email-sender">{email.sender}</span>
                          <time className="email-time">{email.time}</time>
                        </div>
                        <div className="email-subject">{email.subject}</div>
                        <p className="email-snippet">{email.preview}</p>
                        <div className="email-tags">
                          {/* Feature 1: Explainable Priority Badge */}
                          <span className={`priority-pill score-${Math.round((email.priorityScore || 50) / 10) * 10}`}>
                            {email.priorityLevel || 'Normal'} ({email.priorityScore || 50}/100)
                          </span>
                          <span className={`badge ${catClass}`}>{email.category}</span>
                          {email.needsHumanReview && (
                            <span className="badge human-review">
                              {email.reviewStatus === 'approved' ? '✓ Approved' : 'Review Needed'}
                            </span>
                          )}
                          {email.unread && <span className="badge-unread">Unread</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {filteredEmails.length === 0 && (
                  <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
                    No emails found in this view.
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Detailed Reader, Priority Reason, Feedback, & Draft Editor */}
            <div className="detail-pane">
              {selectedEmail ? (
                <>
                  <div className="detail-actions-bar">
                    <span className="eyebrow">MESSAGE DETAILS</span>
                    <button className="btn-secondary" onClick={handleArchive} disabled={busy}>
                      Archive in Gmail
                    </button>
                  </div>

                  <h2 className="detail-subject-title">{selectedEmail.subject}</h2>

                  <div className="sender-card">
                    <div className="avatar">
                      {(selectedEmail.sender || '?')[0].toUpperCase()}
                    </div>
                    <div className="sender-meta">
                      <b>{selectedEmail.sender}</b>
                      <small>{selectedEmail.email}</small>
                    </div>
                    <time style={{ fontSize: 12, color: '#94a3b8' }}>{selectedEmail.time}</time>
                  </div>

                  {/* Feature 1: Explainable Priority Intelligence Card */}
                  <div className="priority-card">
                    <div className="priority-card-header">
                      <div className="score-meter-wrap">
                        <span className="score-number">{selectedEmail.priorityScore || 50}</span>
                        <div className="score-label-col">
                          <b>{selectedEmail.priorityLevel || 'Normal'} Priority</b>
                          <small>Explainable Heuristic Score (0-100)</small>
                        </div>
                      </div>
                      <span className={`badge ${(selectedEmail.category || '').toLowerCase().replace(/\s+/g, '-')}`}>
                        {selectedEmail.category}
                      </span>
                    </div>

                    <div className="priority-explanation-text">
                      <b>Signal Breakdown: </b>
                      {selectedEmail.priorityExplanation || selectedEmail.explanation}
                    </div>

                    <div className="insight-meta">
                      <span>Action: <b>{selectedEmail.recommendedAction || 'reply'}</b></span>
                      <span>
                        Deadline:{' '}
                        <b style={{ color: selectedEmail.deadline ? '#dc2626' : '#64748b' }}>
                          {selectedEmail.deadline || 'No deadline detected'}
                        </b>
                      </span>
                      {selectedEmail.preferenceApplied && (
                        <span style={{ color: '#4f46e5', fontWeight: 600 }}>
                          ⚙️ {selectedEmail.preferenceApplied}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Human-In-The-Loop Flag Notification */}
                  {selectedEmail.needsHumanReview && (
                    <div className="review-action-box">
                      <h4>⚠️ Human Review Queue Flagged</h4>
                      <p>
                        <b>Reason:</b> {selectedEmail.humanReviewReason || selectedEmail.explanation}
                      </p>
                      <p>
                        This email involves financial, credential, or sensitive liability risks. Automated replies are strictly disabled.
                      </p>
                      <div className="review-button-group">
                        <button
                          className="btn-action"
                          style={{ background: '#10b981', color: '#fff' }}
                          onClick={() => handleReviewAction('approve')}
                          disabled={busy}
                        >
                          Approve Action
                        </button>
                        <button
                          className="btn-action"
                          style={{ background: '#64748b', color: '#fff' }}
                          onClick={() => handleReviewAction('dismiss')}
                          disabled={busy}
                        >
                          Dismiss Alert
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Email Body */}
                  <div className="email-body-display">
                    {selectedEmail.body || selectedEmail.preview || '(No text body found)'}
                  </div>

                  {/* Feature 4: Feedback & Personalization Section */}
                  <div className="personalization-box">
                    <div className="personalization-header">
                      <b>Feedback & Classification Correction</b>
                      <small>Correct category or priority to teach your personal rules</small>
                    </div>

                    <form onSubmit={handleSubmitFeedback} className="feedback-form">
                      <div className="feedback-row">
                        <div className="feedback-field">
                          <label>Category:</label>
                          <select
                            value={feedbackCategory}
                            onChange={(e) => setFeedbackCategory(e.target.value)}
                          >
                            <option value="Urgent">Urgent</option>
                            <option value="Important">Important</option>
                            <option value="Routine">Routine</option>
                            <option value="Human review">Human review</option>
                            <option value="Promotional">Promotional</option>
                          </select>
                        </div>

                        <div className="feedback-field">
                          <label>Adjust Priority (0-100):</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={feedbackPriority}
                            onChange={(e) => setFeedbackPriority(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="feedback-field">
                        <label>Reason / Note for correction:</label>
                        <input
                          type="text"
                          placeholder="e.g. Strategic client or low-priority vendor newsletter"
                          value={feedbackReason}
                          onChange={(e) => setFeedbackReason(e.target.value)}
                        />
                      </div>

                      <div className="feedback-checkbox-row">
                        <label>
                          <input
                            type="checkbox"
                            checked={feedbackApplySender}
                            onChange={(e) => setFeedbackApplySender(e.target.checked)}
                          />
                          Apply this rule to all future emails from {selectedEmail.sender} ({selectedEmail.email})
                        </label>
                        <button type="submit" className="btn-secondary" disabled={busy} style={{ marginLeft: 'auto' }}>
                          Save Correction Rule
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Reply Drafting Section */}
                  <div className="reply-section">
                    <div className="reply-header">
                      <b>Context-Aware Suggested Reply</b>
                      <button
                        className="btn-secondary"
                        style={{ fontSize: 11, padding: '4px 10px' }}
                        onClick={handleRegenerateReply}
                        disabled={busy}
                      >
                        ↻ Regenerate Draft
                      </button>
                    </div>

                    <textarea
                      className="reply-textarea"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Context-aware reply will be drafted here..."
                    />

                    <div className="reply-actions">
                      <span className="reply-disclaimer">
                        🔒 Saved exclusively as a Gmail draft. Never sent automatically.
                      </span>
                      <button className="btn-primary" onClick={handleSaveDraft} disabled={busy}>
                        Save to Gmail Drafts
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ padding: 60, textAlign: 'center', color: '#94a3b8' }}>
                  Select an email to view details.
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 3: Executive Daily Briefing View (Feature 3) */}
        {activeTab === 'digest' && (
          <div className="digest-view">
            <div className="pane-header" style={{ padding: 0, paddingBottom: 16 }}>
              <div>
                <h2>Executive Daily Briefing</h2>
                <p style={{ fontSize: 13, color: '#64748b' }}>
                  5-section cognitive breakdown: Action items today, pending replies, deadlines, waiting on response, and routine rollups.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  className="btn-secondary"
                  onClick={() => handleGenerateDigest(false)}
                  disabled={busy}
                >
                  Regenerate Preview
                </button>
                {status.connected && (
                  <button
                    className="btn-primary"
                    onClick={() => handleGenerateDigest(true)}
                    disabled={busy}
                  >
                    Save Briefing to Gmail Drafts
                  </button>
                )}
              </div>
            </div>

            {activeDigest ? (
              <div className="digest-markdown-card">
                {activeDigest.contentMarkdown}
              </div>
            ) : (
              <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
                No briefing generated yet today. Click "Generate Briefing Now" above.
              </div>
            )}
          </div>
        )}

        {/* VIEW 4: Settings View */}
        {activeTab === 'settings' && (
          <div className="settings-view">
            <div className="pane-header" style={{ padding: 0, paddingBottom: 12, marginBottom: 8 }}>
              <div>
                <h2>InboxPilot Configuration</h2>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Manage your AI intelligence provider, scheduling parameters, and tone preferences.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label>AI Classification & Drafting Provider</label>
                <select
                  value={settings.aiProvider}
                  onChange={(e) => setSettings({ ...settings, aiProvider: e.target.value })}
                >
                  <option value="rules">Deterministic Semantic Rules (Offline Safe)</option>
                  <option value="gemini">Google Gemini LLM</option>
                  <option value="openai">OpenAI GPT</option>
                </select>
                <small>Configured backend API keys are used for semantic classification.</small>
              </div>

              <div className="form-group">
                <label>Preferred Reply Tone</label>
                <input
                  type="text"
                  value={settings.userTone}
                  onChange={(e) => setSettings({ ...settings, userTone: e.target.value })}
                  placeholder="e.g. Professional and concise, Warm and collaborative"
                />
              </div>

              <div className="form-group">
                <label>Default Signature</label>
                <textarea
                  rows={3}
                  value={settings.userSignature}
                  onChange={(e) => setSettings({ ...settings, userSignature: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label>Daily Briefing Scheduled Time (24h)</label>
                  <input
                    type="time"
                    value={settings.digestTime}
                    onChange={(e) => setSettings({ ...settings, digestTime: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Time Zone</label>
                  <input
                    type="text"
                    value={settings.timeZone}
                    onChange={(e) => setSettings({ ...settings, timeZone: e.target.value })}
                  />
                </div>
              </div>

              <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start', marginTop: 4 }} disabled={busy}>
                Save Preferences
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
