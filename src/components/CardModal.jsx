import React, { useState, useEffect } from 'react';
import { db } from '../db';
import { Sparkles, Trash2, X, AlertCircle, FileDown } from 'lucide-react';

export default function CardModal({ card, board, onClose, onDelete, currentUser }) {
  // Local form states to prevent cursor jumping
  const [title, setTitle] = useState(card.title);
  const [status, setStatus] = useState(card.status);
  const [dueDate, setDueDate] = useState(card.dueDate || '');
  const [notes, setNotes] = useState(card.notes || '');
  const [metadata, setMetadata] = useState(card.metadata || {});
  
  // Save Feedback States
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  
  // AI States
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('gemini-1.5-flash');
  const [aiOutput, setAiOutput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  
  // Sync Status
  const [syncStatus, setSyncStatus] = useState('');

  // Reset form states when card selection changes
  useEffect(() => {
    setTitle(card.title);
    setStatus(card.status);
    setDueDate(card.dueDate || '');
    setNotes(card.notes || '');
    setMetadata(card.metadata || {});
    setSaveMessage('');
  }, [card.id]);

  // Load API Key and Target Model on user switch
  useEffect(() => {
    async function loadKey() {
      if (!currentUser) return;
      const keySetting = await db.settings.get(`${currentUser}_gemini_api_key`);
      const modelSetting = await db.settings.get(`${currentUser}_gemini_model`);
      if (keySetting) {
        setAiApiKey(keySetting.value);
      }
      if (modelSetting) {
        setAiModel(modelSetting.value);
      } else {
        setAiModel('gemini-1.5-flash');
      }
    }
    loadKey();
  }, [currentUser]);

  // 💾 Explicit Save All Changes Handler
  const handleSaveAll = async () => {
    setSaving(true);
    setSaveMessage('Saving...');
    try {
      const latestCard = await db.cards.get(card.id);
      if (latestCard) {
        latestCard.title = title;
        latestCard.status = status;
        latestCard.dueDate = dueDate;
        latestCard.notes = notes;
        latestCard.metadata = metadata;
        
        await db.cards.put(latestCard);
        setSaveMessage('✅ Saved successfully!');
        setTimeout(() => setSaveMessage(''), 3000);
      } else {
        setSaveMessage('❌ Card not found in database.');
      }
    } catch (e) {
      setSaveMessage('❌ Save failed: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  // Silent save on close to prevent accidental data loss
  const handleClose = async () => {
    try {
      const latestCard = await db.cards.get(card.id);
      if (latestCard) {
        latestCard.title = title;
        latestCard.status = status;
        latestCard.dueDate = dueDate;
        latestCard.notes = notes;
        latestCard.metadata = metadata;
        await db.cards.put(latestCard);
      }
    } catch (e) {
      console.error("Auto-save on close failed: ", e);
    }
    onClose();
  };

  const handleMetadataLocalChange = (name, value) => {
    setMetadata(prev => ({ ...prev, [name]: value }));
  };

  // Run Gemini API Call with dynamic model targets
  const handleAskAI = async (promptText) => {
    if (!aiApiKey) {
      setAiOutput("❌ Please configure your Google Gemini API Key in the settings first!");
      return;
    }
    setAiLoading(true);
    setAiOutput("🤖 AI is processing the requirements context. Please wait...");

    const requestBody = {
      contents: [{
        parts: [{ text: promptText }]
      }],
      generationConfig: {
        temperature: 0.3
      }
    };

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${aiModel}:generateContent?key=${aiApiKey}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(requestBody)
        }
      );
      
      if (response.status === 503) {
        setAiOutput(`❌ Google Service Unavailable (503): The requested model "${aiModel}" is currently overloaded or experiencing a temporary outage in your region.\n\n👉 Action: Please go to the "AI Settings" tab and switch to a stable fallback model like "Gemini 2.0 Flash" or "Gemini 1.5 Flash".`);
        setAiLoading(false);
        return;
      }

      if (!response.ok) {
        let errMsg = 'Request failed';
        try {
          const errData = await response.json();
          errMsg = errData.error?.message || errMsg;
        } catch (_) {
          errMsg = `HTTP Error ${response.status}: ${response.statusText || 'Unknown server response'}`;
        }
        setAiOutput(`❌ API Error: ${errMsg}`);
        setAiLoading(false);
        return;
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      setAiOutput(text || 'Empty response.');
    } catch (e) {
      setAiOutput(`❌ Connection Failure: ${e.message}`);
    } finally {
      setAiLoading(false);
    }
  };

  // 📁 Sync generated AI output directly to local disk (Browser File System Access API)
  const handleSyncToWorkspace = async () => {
    if (!aiOutput || aiOutput.startsWith('🤖') || aiOutput.startsWith('❌')) {
      setSyncStatus('❌ Please generate valid AI output first!');
      return;
    }

    try {
      setSyncStatus('📂 Opening folder picker...');
      const directoryHandle = await window.showDirectoryPicker();
      
      let subfolderName = 'scripts';
      let fileName = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;

      if (board.templateType === 'youtube') {
        const isShort = metadata.videoType === 'Short';
        subfolderName = isShort ? 'scripts/shorts' : 'scripts/longs';
      } else if (board.templateType === 'dsa') {
        subfolderName = 'dsa_solutions';
        fileName = `${title.replace(/\s+/g, '')}.java`;
      } else if (board.templateType === 'learning') {
        subfolderName = 'learning_syllabi';
      }

      let currentDirHandle = directoryHandle;
      const paths = subfolderName.split('/');
      for (const path of paths) {
        currentDirHandle = await currentDirHandle.getDirectoryHandle(path, { create: true });
      }

      const fileHandle = await currentDirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(aiOutput);
      await writable.close();

      setSyncStatus(`✅ Saved to: /${subfolderName}/${fileName}`);
      setTimeout(() => setSyncStatus(''), 4000);
    } catch (e) {
      setSyncStatus(`❌ Sync Failed: ${e.name === 'AbortError' ? 'Cancelled by user' : e.message}`);
    }
  };

  const triggerAiAction = (actionType) => {
    let prompt = `You are a professional system development and content planner assistant.
Here is the context of our current workspace card:
Board Name: ${board.title}
Template Configuration: ${board.templateType}
Topic Title: ${title}
Status: ${status}
Notes & Comments: ${notes}
Metadata Parameters: ${JSON.stringify(metadata)}

`;

    if (actionType === 'auto_plan') {
      prompt += `Analyze this topic and output a complete implementation outline. 
Format it using the 'Theory First, Practical Second' flow:
1. Deep Theory explanation using a clear, relatable real-world analogy. No hype.
2. Exact hands-on practical exercise (including sample code or configurations if relevant).
3. 3 core tradeoffs and gotchas to watch out for.`;
    } else if (actionType === 'break_tasks') {
      prompt += `Break this topic down into a detailed checklist of 5 step-by-step sub-tasks that are immediately actionable.`;
    }

    handleAskAI(prompt);
  };

  const handleCustomPromptSubmit = (e) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;
    const finalPrompt = `Topic: ${title}\nNotes: ${notes}\nMetadata: ${JSON.stringify(metadata)}\n\nUser request: ${customPrompt}`;
    handleAskAI(finalPrompt);
  };

  const columns = board.columns || ['Ideas', 'In Progress', 'Done'];
  const fields = board.fields || [];

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        
        {/* 📝 LEFT PANEL: EDITABLE FORMS & METADATA */}
        <div className="modal-left">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-color)', textTransform: 'uppercase' }}>
              {((board && board.title) || '').toUpperCase()} SCHEMA
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button 
                onClick={onDelete} 
                className="btn btn-secondary" 
                style={{ color: 'var(--danger-color)', padding: '0.5rem' }}
                title="Delete Card"
              >
                <Trash2 size={16} />
              </button>
              <button 
                onClick={handleClose} 
                className="btn btn-secondary" 
                style={{ padding: '0.5rem' }}
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="form-group">
            <label>Topic Title</label>
            <input 
              type="text" 
              value={title} 
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., PostgreSQL indexing tricks"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label>Status</label>
              <select 
                value={status} 
                onChange={(e) => setStatus(e.target.value)}
              >
                {columns.map(col => (
                  <option key={col} value={col}>{col}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Due / Target Date</label>
              <input 
                type="date" 
                value={dueDate} 
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          {/* 🏷️ DYNAMICALLY RENDERED SCHEMA FIELDS */}
          {fields.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: fields.length > 1 ? '1fr 1fr' : '1fr', gap: '1rem' }}>
              {fields.map(field => (
                <div key={field.name} className="form-group">
                  <label>{field.label}</label>
                  {field.type === 'select' ? (
                    <select
                      value={metadata[field.name] || ''}
                      onChange={(e) => handleMetadataLocalChange(field.name, e.target.value)}
                    >
                      <option value="">-- Select Option --</option>
                      {field.options?.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={metadata[field.name] || ''}
                      onChange={(e) => handleMetadataLocalChange(field.name, e.target.value)}
                      placeholder={`Enter ${field.label}...`}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="form-group" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <label>Notes & Comments</label>
            <textarea 
              value={notes} 
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Jot down details, problem statements, or specific points to cover here..."
              style={{ flex: 1 }}
            />
          </div>

          {/* 💾 Explicit Save Button Footer */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '1.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
            <button 
              onClick={handleSaveAll}
              className="btn"
              disabled={saving}
              style={{ padding: '0.625rem 1.5rem' }}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
            {saveMessage && (
              <span style={{ 
                fontSize: '0.85rem', 
                fontWeight: 600, 
                color: saveMessage.includes('✅') ? 'var(--secondary-color)' : 'var(--danger-color)' 
              }}>
                {saveMessage}
              </span>
            )}
          </div>

        </div>

        {/* 🤖 RIGHT PANEL: GEMINI AI ASSISTANT */}
        <div className="modal-right">
          <div className="ai-header">
            <Sparkles size={22} />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Google Gemini Assistant</h3>
          </div>

          {!aiApiKey && (
            <div style={{ display: 'flex', gap: '0.75rem', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'rgba(239, 68, 68, 0.05)', marginBottom: '1.5rem' }}>
              <AlertCircle size={20} style={{ color: 'var(--danger-color)', flexShrink: 0 }} />
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <strong>No API Key Configured:</strong> Go to the <strong>AI Settings</strong> tab on the sidebar to add your free Google Gemini API Key.
              </div>
            </div>
          )}

          <div className="ai-output-box">
            {aiOutput || "Hello! Select one of the pre-configured options below or type a custom request, and I'll generate the content based on your planning notes."}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Dynamic AI Buttons & File Sync */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button 
                  disabled={aiLoading}
                  onClick={() => triggerAiAction('auto_plan')} 
                  className="btn" 
                  style={{ fontSize: '0.75rem', padding: '0.5rem 0.75rem' }}
                >
                  Autoplan Topic (60:40)
                </button>
                <button 
                  disabled={aiLoading}
                  onClick={() => triggerAiAction('break_tasks')} 
                  className="btn btn-secondary" 
                  style={{ fontSize: '0.75rem', padding: '0.5rem 0.75rem' }}
                >
                  Break Down Tasks
                </button>
              </div>

              {/* Direct Workspace Sync Button */}
              <button
                disabled={aiLoading || !aiOutput}
                onClick={handleSyncToWorkspace}
                className="btn btn-secondary"
                style={{ 
                  fontSize: '0.75rem', 
                  padding: '0.5rem 0.75rem',
                  borderColor: 'var(--secondary-color)',
                  color: 'var(--secondary-color)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                <FileDown size={14} />
                Sync Script
              </button>
            </div>

            {syncStatus && (
              <p style={{ 
                fontSize: '0.8rem', 
                fontWeight: 600, 
                color: syncStatus.includes('✅') ? 'var(--secondary-color)' : syncStatus.includes('❌') ? 'var(--danger-color)' : 'var(--text-muted)' 
              }}>
                {syncStatus}
              </p>
            )}

            {/* Custom Input Form */}
            <form onSubmit={handleCustomPromptSubmit} style={{ display: 'flex', gap: '0.5rem' }}>
              <input 
                type="text" 
                value={customPrompt} 
                onChange={(e) => setCustomPrompt(e.target.value)} 
                placeholder="Ask custom question..."
                style={{ flex: 1, padding: '0.5rem' }}
                disabled={aiLoading}
              />
              <button 
                type="submit" 
                className="btn btn-secondary" 
                style={{ padding: '0.5rem 1rem' }}
                disabled={aiLoading}
              >
                Send
              </button>
            </form>
          </div>
        </div>

      </div>
    </div>
  );
}
