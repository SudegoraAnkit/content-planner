import React from 'react';
import { LayoutDashboard, Calendar, ListTodo, Settings, Plus, FolderHeart } from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab, boards, activeBoardId, setActiveBoardId, onCreateBoard, currentUser, onLogout }) {
  return (
    <div className="sidebar">
      <div className="brand">
        <FolderHeart size={28} />
        <span>TechPlanner AI</span>
      </div>

      <nav style={{ flex: 1 }}>
        <ul className="menu-list">
          <li 
            className={`menu-item ${activeTab === 'boards' ? 'active' : ''}`}
            onClick={() => setActiveTab('boards')}
          >
            <LayoutDashboard size={20} />
            <span>Plan Boards</span>
          </li>
          <li 
            className={`menu-item ${activeTab === 'calendar' ? 'active' : ''}`}
            onClick={() => setActiveTab('calendar')}
          >
            <Calendar size={20} />
            <span>Calendar View</span>
          </li>
          <li 
            className={`menu-item ${activeTab === 'list' ? 'active' : ''}`}
            onClick={() => setActiveTab('list')}
          >
            <ListTodo size={20} />
            <span>Roadmap View</span>
          </li>
          <li 
            className={`menu-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={20} />
            <span>AI Settings</span>
          </li>
        </ul>

        {activeTab === 'boards' && (
          <div style={{ marginTop: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', padding: '0 0.5rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>My Boards</span>
              <button 
                onClick={onCreateBoard}
                style={{ background: 'none', border: 'none', color: 'var(--primary-color)', cursor: 'pointer' }}
              >
                <Plus size={16} />
              </button>
            </div>
            <ul className="menu-list" style={{ gap: '0.25rem' }}>
              {boards.map(board => (
                <li
                  key={board.id}
                  className={`menu-item ${activeBoardId === board.id ? 'active' : ''}`}
                  style={{ fontSize: '0.85rem', padding: '0.5rem 1rem' }}
                  onClick={() => setActiveBoardId(board.id)}
                >
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{board.title}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </nav>

      {/* User Session profile info at bottom of sidebar */}
      {currentUser && (
        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0 0.5rem' }}>
            <div style={{ height: '32px', width: '32px', borderRadius: '50%', backgroundColor: 'var(--primary-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.85rem', color: '#fff' }}>
              {currentUser[0]?.toUpperCase() || 'U'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-color)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentUser}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Local Session</span>
            </div>
          </div>
          <button 
            onClick={onLogout}
            className="btn btn-secondary" 
            style={{ fontSize: '0.75rem', padding: '0.4rem', justifyContent: 'center' }}
          >
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

