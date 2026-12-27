import React, { useState } from 'react';
import { db, seedUserTemplates } from '../db';
import { FolderHeart, KeyRound, User, Lock, AlertCircle, Check } from 'lucide-react';

export default function AuthView({ onLoginSuccess }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    
    if (!username.trim() || !password.trim()) {
      setError('Please fill in all credentials.');
      return;
    }

    setLoading(true);

    try {
      if (isSignUp) {
        // Sign Up Flow
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          setLoading(false);
          return;
        }

        // Check if user already exists
        const existingUser = await db.users.where('username').equalsIgnoreCase(username.trim()).first();
        if (existingUser) {
          setError('Username is already taken.');
          setLoading(false);
          return;
        }

        // Add user
        await db.users.add({
          username: username.trim(),
          password: password // In local mock auth, simple password storage is used
        });

        // Seed default templates for this user
        await seedUserTemplates(username.trim());

        setSuccess('🎉 Account created! Logging you in...');
        setTimeout(() => {
          onLoginSuccess(username.trim());
        }, 1500);

      } else {
        // Sign In Flow
        const user = await db.users.where('username').equalsIgnoreCase(username.trim()).first();
        if (!user || user.password !== password) {
          setError('Invalid username or password.');
          setLoading(false);
          return;
        }

        setSuccess('✅ Access granted! Welcoming back...');
        setTimeout(() => {
          onLoginSuccess(username.trim());
        }, 1200);
      }
    } catch (err) {
      setError('System Error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100vh',
      width: '100vw',
      backgroundColor: '#070a13',
      backgroundImage: 'radial-gradient(circle at 10% 20%, rgba(99, 102, 241, 0.15) 0%, transparent 40%), radial-gradient(circle at 90% 80%, rgba(16, 185, 129, 0.1) 0%, transparent 40%)',
      overflow: 'hidden'
    }}>
      <div style={{
        backgroundColor: 'rgba(17, 24, 39, 0.8)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '16px',
        boxShadow: 'var(--shadow-lg)',
        padding: '2.5rem',
        width: '100%',
        maxWidth: '420px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        transform: 'translateY(-20px)',
        transition: 'all 0.3s ease'
      }}>
        
        {/* Brand Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '2rem' }}>
          <FolderHeart size={32} style={{ color: 'var(--primary-color)' }} />
          <span style={{ fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-0.025em' }}>TechPlanner AI</span>
        </div>

        {/* Tab Switcher */}
        <div style={{ display: 'flex', width: '100%', backgroundColor: 'var(--bg-color)', padding: '0.25rem', borderRadius: '8px', marginBottom: '1.75rem', border: '1px solid var(--border-color)' }}>
          <button
            onClick={() => { setIsSignUp(false); setError(''); setSuccess(''); }}
            style={{
              flex: 1,
              padding: '0.5rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
              backgroundColor: !isSignUp ? 'var(--surface-color)' : 'transparent',
              color: !isSignUp ? 'var(--text-color)' : 'var(--text-muted)',
              transition: 'all 0.2s ease'
            }}
          >
            Sign In
          </button>
          <button
            onClick={() => { setIsSignUp(true); setError(''); setSuccess(''); }}
            style={{
              flex: 1,
              padding: '0.5rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
              backgroundColor: isSignUp ? 'var(--surface-color)' : 'transparent',
              color: isSignUp ? 'var(--text-color)' : 'var(--text-muted)',
              transition: 'all 0.2s ease'
            }}
          >
            Sign Up
          </button>
        </div>

        {/* Status Alerts */}
        {error && (
          <div style={{ display: 'flex', gap: '0.5rem', width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid var(--danger-color)', backgroundColor: 'rgba(239, 68, 68, 0.05)', marginBottom: '1rem', fontSize: '0.8rem' }}>
            <AlertCircle size={16} style={{ color: 'var(--danger-color)', flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div style={{ display: 'flex', gap: '0.5rem', width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid var(--secondary-color)', backgroundColor: 'rgba(16, 185, 129, 0.05)', marginBottom: '1rem', fontSize: '0.8rem' }}>
            <Check size={16} style={{ color: 'var(--secondary-color)', flexShrink: 0 }} />
            <span>{success}</span>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} style={{ width: '100%' }}>
          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
              <User size={14} />
              <span>Username</span>
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. ankit_rai"
              disabled={loading}
              style={{ width: '100%' }}
            />
          </div>

          <div className="form-group" style={{ marginBottom: isSignUp ? '1rem' : '1.75rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
              <Lock size={14} />
              <span>Password</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={loading}
              style={{ width: '100%' }}
            />
          </div>

          {isSignUp && (
            <div className="form-group" style={{ marginBottom: '1.75rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
                <KeyRound size={14} />
                <span>Confirm Password</span>
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                disabled={loading}
                style={{ width: '100%' }}
              />
            </div>
          )}

          <button
            type="submit"
            className="btn"
            disabled={loading}
            style={{ width: '100%', justifyContent: 'center', padding: '0.75rem', fontSize: '0.9rem' }}
          >
            {loading ? 'Processing...' : isSignUp ? 'Create Account' : 'Sign In'}
          </button>
        </form>

      </div>
    </div>
  );
}
