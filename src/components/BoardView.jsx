import React, { useState, useRef } from 'react';
import { Plus, ListCollapse, Trash2, Check, Pencil, GripVertical } from 'lucide-react';

const COLUMN_COLORS = ['#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#10b981', '#6b7280'];

export default function BoardView({ board, cards, onAddCard, onSelectCard, onAddColumn, onDeleteColumn, onRenameBoard, onDeleteBoard, onMoveCard }) {
  const [newColumnName, setNewColumnName] = useState('');
  const [showAddCol, setShowAddCol] = useState(false);

  // Drag-and-drop state
  const [draggedCardId, setDraggedCardId] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);

  // Filter cards belonging to the active board
  const boardCards = cards.filter(card => card.boardId === board.id);
  
  // Use dynamic columns from the board, fallback to a default if none defined
  const columns = board.columns || ['Ideas', 'In Progress', 'Done'];

  const handleAddColumnSubmit = (e) => {
    e.preventDefault();
    if (!newColumnName.trim()) return;
    onAddColumn(newColumnName.trim());
    setNewColumnName('');
    setShowAddCol(false);
  };

  const handleRename = () => {
    const newName = prompt("Rename Board Title:", board.title);
    if (newName && newName.trim()) {
      onRenameBoard(board.id, newName.trim());
    }
  };

  const handleDelete = () => {
    if (confirm(`⚠️ CRITICAL WARNING:\nAre you sure you want to permanently delete the board "${board.title}"?\nAll associated cards, tasks, and notes will be deleted forever.`)) {
      onDeleteBoard(board.id);
    }
  };

  // ────────────────────────────────────────
  // 🖱️ HTML5 Drag-and-Drop Event Handlers
  // ────────────────────────────────────────
  const handleDragStart = (e, cardId) => {
    setDraggedCardId(cardId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', cardId.toString());
    // Add slight delay to allow the browser to render the drag ghost
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-card-id="${cardId}"]`);
      if (el) el.classList.add('dragging');
    });
  };

  const handleDragEnd = () => {
    // Clean up all visual states
    setDraggedCardId(null);
    setDragOverColumn(null);
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  };

  const handleDragOver = (e, columnName) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== columnName) {
      setDragOverColumn(columnName);
    }
  };

  const handleDragLeave = (e, columnName) => {
    // Only clear if truly leaving the column (not entering a child element)
    const relatedTarget = e.relatedTarget;
    const currentTarget = e.currentTarget;
    if (!currentTarget.contains(relatedTarget)) {
      setDragOverColumn(null);
    }
  };

  const handleDrop = (e, targetColumnName) => {
    e.preventDefault();
    setDragOverColumn(null);

    const cardId = parseInt(e.dataTransfer.getData('text/plain'), 10);
    if (!isNaN(cardId) && onMoveCard) {
      onMoveCard(cardId, targetColumnName);
    }

    // Clean up
    setDraggedCardId(null);
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      
      {/* Board Header & Stage Manager */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>{board.title}</h2>
            
            <div style={{ display: 'inline-flex', gap: '0.25rem', alignItems: 'center' }}>
              <button 
                onClick={handleRename}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: '0.25rem' }}
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--text-color)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                title="Rename Board"
              >
                <Pencil size={14} />
              </button>
              <button 
                onClick={handleDelete}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: '0.25rem' }}
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--danger-color)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                title="Delete Board"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Template configuration: <strong style={{ color: 'var(--primary-color)' }}>{(board.templateType || 'custom').toUpperCase()}</strong>
          </p>
        </div>
        
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {showAddCol ? (
            <form onSubmit={handleAddColumnSubmit} style={{ display: 'flex', gap: '0.25rem', backgroundColor: 'var(--surface-color)', padding: '0.25rem', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
              <input 
                type="text" 
                value={newColumnName}
                onChange={(e) => setNewColumnName(e.target.value)}
                placeholder="New stage name..."
                style={{ background: 'none', border: 'none', color: '#fff', fontSize: '0.8rem', padding: '0.25rem 0.5rem', outline: 'none' }}
                autoFocus
              />
              <button type="submit" className="btn" style={{ padding: '0.25rem 0.5rem', borderRadius: '4px' }}>
                <Check size={14} />
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAddCol(false)} style={{ padding: '0.25rem 0.5rem', borderRadius: '4px' }}>
                <XButton size={14} />
              </button>
            </form>
          ) : (
            <button className="btn btn-secondary" onClick={() => setShowAddCol(true)}>
              <Plus size={16} />
              <span>Add Stage</span>
            </button>
          )}

          <button className="btn" onClick={onAddCard}>
            <Plus size={16} />
            <span>Add New Topic</span>
          </button>
        </div>
      </div>

      <div className="kanban-grid">
        {columns.map((columnName, idx) => {
          const colCards = boardCards.filter(card => card.status === columnName);
          const color = COLUMN_COLORS[idx % COLUMN_COLORS.length];
          const isDropTarget = dragOverColumn === columnName && draggedCardId !== null;
          
          return (
            <div 
              key={columnName} 
              className={`kanban-column ${isDropTarget ? 'column-drop-active' : ''}`}
              onDragOver={(e) => handleDragOver(e, columnName)}
              onDragLeave={(e) => handleDragLeave(e, columnName)}
              onDrop={(e) => handleDrop(e, columnName)}
            >
              <div className="column-header">
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <span style={{ height: '8px', width: '8px', borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }} title={columnName}>{columnName}</span>
                </span>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                  <span className="badge">{colCards.length}</span>
                  {/* Delete Stage Option */}
                  {columns.length > 1 && (
                    <button 
                      onClick={() => onDeleteColumn(columnName)}
                      style={{ 
                        background: 'none', 
                        border: 'none', 
                        color: 'var(--text-muted)', 
                        cursor: 'pointer', 
                        padding: '0.15rem',
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.color = 'var(--danger-color)'}
                      onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                      title={`Delete "${columnName}" Stage`}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div className="cards-container">
                {colCards.map(card => (
                  <div 
                    key={card.id}
                    data-card-id={card.id}
                    className={`kanban-card ${draggedCardId === card.id ? 'dragging' : ''}`}
                    draggable="true"
                    onDragStart={(e) => handleDragStart(e, card.id)}
                    onDragEnd={handleDragEnd}
                    onClick={() => onSelectCard(card)}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <span 
                        className="drag-handle"
                        onMouseDown={(e) => e.stopPropagation()}
                        title="Drag to move"
                      >
                        <GripVertical size={14} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="card-title">{card.title}</div>
                        
                        {card.notes && (
                          <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: '0.5rem' }}>
                            {card.notes}
                          </p>
                        )}

                        <div className="card-footer">
                          {card.dueDate ? (
                            <span className="card-date">
                              {new Date(card.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            </span>
                          ) : (
                            <span className="card-date" style={{ opacity: 0.5 }}>No date</span>
                          )}

                          {/* Display first metadata select field as badge */}
                          {board.fields && board.fields.length > 0 && (
                            (() => {
                              const firstField = board.fields[0];
                              const val = card.metadata?.[firstField.name];
                              if (val) {
                                return (
                                  <span className="card-type" style={{
                                    backgroundColor: 'rgba(99, 102, 241, 0.15)',
                                    color: 'var(--primary-color)'
                                  }}>
                                    {val}
                                  </span>
                                );
                              }
                              return null;
                            })()
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Empty column drop zone — always visible when dragging */}
                {colCards.length === 0 && (
                  <div 
                    className={`empty-drop-zone ${isDropTarget ? 'drop-zone-active' : ''}`}
                  >
                    <ListCollapse size={18} style={{ marginBottom: '0.25rem', opacity: 0.5 }} />
                    {draggedCardId ? 'Drop here' : 'No cards here'}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Inline fallback X button
function XButton({ size }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
  );
}
