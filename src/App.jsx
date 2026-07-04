import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { Kanban, Plus } from 'lucide-react';

// View Components
import Sidebar from './components/Sidebar';
import BoardView from './components/BoardView';
import CalendarView from './components/CalendarView';
import ListView from './components/ListView';
import SettingsView from './components/SettingsView';
import CardModal from './components/CardModal';
import AuthView from './components/AuthView';

export default function App() {
  const [currentUser, setCurrentUser] = useState(localStorage.getItem('currentUser') || null);
  const [activeTab, setActiveTab] = useState('boards');
  const [activeBoardId, setActiveBoardId] = useState(null);
  const [selectedCard, setSelectedCard] = useState(null);

  // Live query boards belonging ONLY to the logged-in user
  const boards = useLiveQuery(() => {
    if (!currentUser) return [];
    return db.boards.where('userId').equals(currentUser).toArray();
  }, [currentUser]) || [];

  // Live query cards belonging to the logged-in user's boards
  const cards = useLiveQuery(async () => {
    if (!currentUser || boards.length === 0) return [];
    const boardIds = boards.map(b => b.id);
    return db.cards.where('boardId').anyOf(boardIds).toArray();
  }, [currentUser, boards]) || [];

  // Set default active board on load or user switch
  useEffect(() => {
    if (boards.length > 0) {
      // Keep active if it still exists in the new user's boards, else select the first one
      const exists = boards.some(b => b.id === activeBoardId);
      if (!exists) {
        setActiveBoardId(boards[0].id);
      }
    } else {
      setActiveBoardId(null);
    }
  }, [boards, activeBoardId]);

  // Auth Handlers
  const handleLoginSuccess = (username) => {
    setCurrentUser(username);
    localStorage.setItem('currentUser', username);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('currentUser');
    setActiveBoardId(null);
    setSelectedCard(null);
  };

  // Active Board Object
  const activeBoard = boards.find(b => b.id === activeBoardId);

  // Handlers
  const handleAddCard = async (boardId) => {
    const targetBoardId = boardId || activeBoardId;
    const targetBoard = boards.find(b => b.id === targetBoardId);
    if (!targetBoardId || !targetBoard) return;
    
    const defaultStatus = targetBoard.columns?.[0] || 'Ideas';
    const newCard = {
      boardId: targetBoardId,
      title: 'New Topic Outline',
      status: defaultStatus,
      dueDate: '',
      notes: '',
      metadata: {},
      order: cards.length
    };
    const id = await db.cards.add(newCard);
    const addedCard = await db.cards.get(id);
    setSelectedCard(addedCard);
  };

  const handleCreateBoard = async () => {
    if (!currentUser) return;
    const title = prompt("Enter Board Title (e.g., My DSA Journey):");
    if (!title) return;
    
    const preset = prompt("Choose Preset Template:\n1. youtube (YouTube Content Calendar)\n2. dsa (Coding LeetCode Track)\n3. learning (Course Syllabus Architect)\n4. custom (Configure columns yourself)\nSelect 1, 2, 3 or 4:", "1");
    if (!preset) return;

    let templateType = 'custom';
    let columns = ['Ideas', 'In Progress', 'Done'];
    let fields = [];
    let selectedView = 'kanban';

    if (preset === '1' || preset.toLowerCase() === 'youtube') {
      templateType = 'youtube';
      columns = ['Ideas', 'Outlining', 'Script Completed', 'Ready to Record', 'Scheduled', 'Published'];
      fields = [
        { name: 'videoType', label: 'Video Format', type: 'select', options: ['Long-Form', 'Short'] },
        { name: 'keywords', label: 'Target Keywords', type: 'text' }
      ];
    } else if (preset === '2' || preset.toLowerCase() === 'dsa') {
      templateType = 'dsa';
      columns = ['To Study', 'In Progress', 'Revise 1', 'Revise 2', 'Revise 3', 'Optimized'];
      fields = [
        { name: 'difficulty', label: 'Difficulty', type: 'select', options: ['Easy', 'Medium', 'Hard'] },
        { name: 'problemLink', label: 'Problem Link', type: 'text' }
      ];
    } else if (preset === '3' || preset.toLowerCase() === 'learning') {
      templateType = 'learning';
      columns = ['To Learn', 'Understanding', 'Practicing', 'Mastered'];
      fields = [
        { name: 'learningPhase', label: 'Core Concept Phase', type: 'select', options: ['Concept Outlining', 'Syllabus Prepped', 'Practice Projects', 'Mastered'] }
      ];
      selectedView = 'list';
    } else {
      // Custom creation config
      const colsInput = prompt("Enter columns (comma-separated):", "Backlog,In Progress,Testing,Done");
      if (colsInput) {
        columns = colsInput.split(',').map(s => s.trim());
      }
      const hasFields = confirm("Would you like to add a custom metadata dropdown selector?");
      if (hasFields) {
        const fieldName = prompt("Field label name (e.g., Difficulty / Category):", "Difficulty");
        const optionsInput = prompt("Enter options (comma-separated):", "Low,Medium,High");
        if (fieldName && optionsInput) {
          fields.push({
            name: fieldName.replace(/\s+/g, ''),
            label: fieldName,
            type: 'select',
            options: optionsInput.split(',').map(s => s.trim())
          });
        }
      }
    }

    const id = await db.boards.add({
      userId: currentUser,
      title: title,
      templateType: templateType,
      columns: columns,
      fields: fields,
      selectedView: selectedView,
      createdAt: new Date().toISOString()
    });
    setActiveBoardId(id);
  };

  const handleSelectCard = (card) => {
    setSelectedCard(card);
  };

  const handleDeleteCard = async (cardId) => {
    if (confirm("Are you sure you want to delete this topic?")) {
      await db.cards.delete(cardId);
      setSelectedCard(null);
    }
  };

  // Add Dynamic Column to Active Board
  const handleAddColumn = async (columnName) => {
    if (!activeBoard) return;
    const currentCols = activeBoard.columns || [];
    if (currentCols.includes(columnName)) {
      alert("❌ This stage already exists!");
      return;
    }
    const updatedBoard = {
      ...activeBoard,
      columns: [...currentCols, columnName]
    };
    await db.boards.put(updatedBoard);
  };

  // Delete Dynamic Column from Active Board
  const handleRemoveColumn = async (columnName) => {
    if (!activeBoard) return;
    const currentCols = activeBoard.columns || [];
    if (currentCols.length <= 1) {
      alert("❌ Cannot delete the last remaining stage!");
      return;
    }

    if (confirm(`Are you sure you want to delete the "${columnName}" stage? Any cards in this stage will be moved to the first stage.`)) {
      const updatedCols = currentCols.filter(col => col !== columnName);
      const fallbackStatus = updatedCols[0];

      // Update board record
      const updatedBoard = {
        ...activeBoard,
        columns: updatedCols
      };
      await db.boards.put(updatedBoard);

      // Re-map cards belonging to the deleted status
      const boardCards = cards.filter(c => c.boardId === activeBoard.id && c.status === columnName);
      for (const card of boardCards) {
        card.status = fallbackStatus;
        await db.cards.put(card);
      }
      
      // Update selected card state if open
      if (selectedCard && selectedCard.status === columnName) {
        setSelectedCard({ ...selectedCard, status: fallbackStatus });
      }
    }
  };

  // Rename Board
  const handleRenameBoard = async (boardId, newTitle) => {
    await db.boards.update(boardId, { title: newTitle });
  };

  // Delete Board and its associated Cards
  const handleDeleteBoard = async (boardId) => {
    await db.cards.where('boardId').equals(boardId).delete();
    await db.boards.delete(boardId);
    
    // Switch active board
    const remainingBoards = boards.filter(b => b.id !== boardId);
    if (remainingBoards.length > 0) {
      setActiveBoardId(remainingBoards[0].id);
    } else {
      setActiveBoardId(null);
    }
  };

  // 🔄 Move Card to new status (Kanban drag-and-drop)
  const handleMoveCard = async (cardId, newStatus) => {
    const card = await db.cards.get(cardId);
    if (card && card.status !== newStatus) {
      card.status = newStatus;
      await db.cards.put(card);
    }
  };

  // 🚪 Redirect to Authentication page if no user session is running
  if (!currentUser) {
    return <AuthView onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="app-container">
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab}
        boards={boards}
        activeBoardId={activeBoardId}
        setActiveBoardId={setActiveBoardId}
        onCreateBoard={handleCreateBoard}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      <main className="main-content">
        {activeTab === 'boards' && (
          activeBoard ? (
            <BoardView 
              board={activeBoard}
              cards={cards}
              onAddCard={handleAddCard}
              onSelectCard={handleSelectCard}
              onAddColumn={handleAddColumn}
              onDeleteColumn={handleRemoveColumn}
              onRenameBoard={handleRenameBoard}
              onDeleteBoard={handleDeleteBoard}
              onMoveCard={handleMoveCard}
            />
          ) : (
            // Beautiful Welcome state when no boards are present
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '80%', textAlign: 'center', maxWidth: '450px', margin: '0 auto' }}>
              <div style={{ backgroundColor: 'rgba(99, 102, 241, 0.1)', padding: '2rem', borderRadius: '50%', marginBottom: '1.5rem' }}>
                <Kanban size={48} style={{ color: 'var(--primary-color)' }} />
              </div>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.75rem' }}>Welcome, {currentUser}!</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: '1.5rem' }}>
                Create a customized planner or select an expert template (YouTube, DSA, learning) to begin organizing your workspace goals.
              </p>
              <button className="btn" onClick={handleCreateBoard}>
                <Plus size={16} />
                <span>Create Your First Board</span>
              </button>
            </div>
          )
        )}

        {activeTab === 'calendar' && (
          <CalendarView 
            cards={cards}
            onSelectCard={handleSelectCard}
          />
        )}

        {activeTab === 'list' && (
          <ListView 
            cards={cards}
            boards={boards}
            onSelectCard={handleSelectCard}
            onAddCard={handleAddCard}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView currentUser={currentUser} />
        )}
      </main>

      {/* Card Details Modal */}
      {selectedCard && (
        <CardModal 
          card={selectedCard}
          board={boards.find(b => b.id === selectedCard.boardId)}
          onClose={() => setSelectedCard(null)}
          onDelete={() => handleDeleteCard(selectedCard.id)}
          currentUser={currentUser}
        />
      )}
    </div>
  );
}
