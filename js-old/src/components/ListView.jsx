import React from 'react';
import { Layers, CheckCircle2, Circle } from 'lucide-react';

export default function ListView({ cards, boards, onSelectCard, onAddCard }) {
  // We group cards by Board and show completion status
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>Roadmap & Progress Tracker</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Track progress metrics across active boards and learning courses.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
        {boards.map(board => {
          const boardCards = cards.filter(c => c.boardId === board.id);
          const completedCards = boardCards.filter(c => c.status === 'Published' || c.status === 'Completed' || c.metadata?.learningPhase === 'Mastered');
          const completionRate = boardCards.length > 0 
            ? Math.round((completedCards.length / boardCards.length) * 100) 
            : 0;

          return (
            <div 
              key={board.id} 
              style={{ 
                backgroundColor: 'var(--surface-color)', 
                border: '1px solid var(--border-color)', 
                borderRadius: '12px', 
                padding: '1.5rem' 
              }}
            >
              {/* Header Info */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Layers size={24} style={{ color: 'var(--primary-color)' }} />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{board.title}</h3>
                      <button 
                        onClick={() => onAddCard(board.id)}
                        style={{ 
                          background: 'none', 
                          border: 'none', 
                          color: 'var(--primary-color)', 
                          cursor: 'pointer',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.35rem',
                          borderRadius: '4px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.15rem'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--surface-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                      >
                        + Add Topic
                      </button>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {boardCards.length} total topics • {completedCards.length} completed
                    </span>
                  </div>
                </div>

                {/* Progress Circle or Bar */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <div style={{ width: '150px', backgroundColor: 'var(--border-color)', height: '6px', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${completionRate}%`, backgroundColor: 'var(--secondary-color)', height: '100%', borderRadius: '3px' }} />
                  </div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, minWidth: '40px', textAlign: 'right' }}>
                    {completionRate}%
                  </span>
                </div>
              </div>

              {/* Table / List of topics */}
              {boardCards.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem' }}>
                  {boardCards.map(card => {
                    const isCompleted = card.status === 'Published' || card.status === 'Completed' || card.metadata?.learningPhase === 'Mastered';
                    
                    return (
                      <div 
                        key={card.id}
                        onClick={() => onSelectCard(card)}
                        style={{ 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'space-between',
                          padding: '0.75rem 1rem', 
                          backgroundColor: 'var(--bg-color)', 
                          border: '1px solid var(--border-color)', 
                          borderRadius: '8px',
                          cursor: 'pointer',
                          transition: 'border-color 0.2s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--primary-color)'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-color)'}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', overflow: 'hidden' }}>
                          {isCompleted ? (
                            <CheckCircle2 size={18} style={{ color: 'var(--secondary-color)', flexShrink: 0 }} />
                          ) : (
                            <Circle size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          )}
                          <span style={{ 
                            fontSize: '0.9rem', 
                            fontWeight: 500,
                            textDecoration: isCompleted ? 'line-through' : 'none',
                            color: isCompleted ? 'var(--text-muted)' : 'var(--text-color)',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden'
                          }}>
                            {card.title}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <span style={{ 
                            fontSize: '0.75rem', 
                            color: 'var(--text-muted)',
                            backgroundColor: 'var(--surface-hover)',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px'
                          }}>
                            {card.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '1rem' }}>
                  No topics designed yet. Go to boards and create a new topic to see progress here.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
