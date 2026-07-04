import React, { useState, useEffect } from 'react';
import { db } from '../db';
import { KeyRound, ShieldCheck, Eye, EyeOff, Sparkles } from 'lucide-react';

export default function SettingsView({ currentUser }) {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-1.5-flash');
  const [showKey, setShowKey] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');

  // Load key and model from DB on mount
  useEffect(() => {
    async function loadSettings() {
      if (!currentUser) return;
      const keySetting = await db.settings.get(`${currentUser}_gemini_api_key`);
      const modelSetting = await db.settings.get(`${currentUser}_gemini_model`);
      
      if (keySetting) setApiKey(keySetting.value);
      else setApiKey('');
      
      if (modelSetting) setModel(modelSetting.value);
      else setModel('gemini-1.5-flash');
    }
    loadSettings();
  }, [currentUser]);

  const handleSave = async () => {
    try {
      if (!currentUser) return;
      await db.settings.put({ key: `${currentUser}_gemini_api_key`, value: apiKey });
      await db.settings.put({ key: `${currentUser}_gemini_model`, value: model });
      setSaveStatus('✅ AI Settings saved successfully!');
      setTimeout(() => setSaveStatus(''), 3000);
    } catch (e) {
      setSaveStatus('❌ Failed to save settings: ' + e.message);
    }
  };

  return (
    <div style={{ maxWidth: '600px' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.5rem' }}>AI Configuration Settings</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Configure your Google AI Studio credentials here. Settings are isolated to your local user session.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', backgroundColor: 'var(--surface-color)', padding: '2rem', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        
        {/* API Key Input */}
        <div className="form-group">
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <KeyRound size={16} />
            <span>Google Gemini API Key</span>
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', position: 'relative' }}>
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              style={{ flex: 1, paddingRight: '2.5rem' }}
            />
            <button 
              type="button"
              onClick={() => setShowKey(!showKey)}
              style={{ 
                position: 'absolute', 
                right: '10px', 
                top: '50%', 
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
            >
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* Model Selector Dropdown */}
        <div className="form-group">
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <Sparkles size={16} style={{ color: 'var(--warning-color)' }} />
            <span>Target Gemini Model</span>
          </label>
          <select 
            value={model} 
            onChange={(e) => setModel(e.target.value)}
            style={{ width: '100%' }}
          >
            <option value="gemini-3.5-flash">Gemini 3.5 Flash (Fastest Reasoning - Recommended)</option>
            <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash-Lite (High-Speed Lightweight)</option>
            <option value="gemini-3-pro">Gemini 3 Pro (Deep Reasoning Preview)</option>
            <option value="gemini-1.5-flash">Gemini 1.5 Flash (Legacy Stable)</option>
            <option value="gemini-2.0-flash-exp">Gemini 2.0 Flash (Stable)</option>
          </select>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            Choose the model that corresponds to your Google AI Studio API Key tier.
          </span>
        </div>

        <button 
          className="btn" 
          onClick={handleSave} 
          style={{ width: '100%', justifyContent: 'center', marginTop: '0.5rem' }}
        >
          Save Configuration
        </button>
        
        {saveStatus && (
          <p style={{ fontSize: '0.85rem', fontWeight: 600, color: saveStatus.includes('✅') ? 'var(--secondary-color)' : 'var(--danger-color)' }}>
            {saveStatus}
          </p>
        )}
      </div>

      <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem', padding: '1rem', borderRadius: '8px', border: '1px dashed var(--border-color)', backgroundColor: 'rgba(99, 102, 241, 0.05)' }}>
        <ShieldCheck size={24} style={{ color: 'var(--primary-color)', flexShrink: 0 }} />
        <div style={{ fontSize: '0.85rem', lineHeight: 1.5 }}>
          <strong>Google Level Security Policy:</strong> Your configuration is stored 100% locally in your browser's IndexedDB. No server-side storage, cloud syncs, or tracking tags. Connections to `generativelanguage.googleapis.com` are direct.
        </div>
      </div>
    </div>
  );
}
