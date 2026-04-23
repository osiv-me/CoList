import { useState } from 'react'

export default function ItemRow({ item, allItems, listId, depth, onToggle, onDelete, onAddChild }) {
  const [showAddChild, setShowAddChild] = useState(false)
  const [childText, setChildText] = useState('')

  const children = allItems.filter(i => i.parent_id === item.id)

  function submitChild(e) {
    e.preventDefault()
    if (!childText.trim()) return
    onAddChild(item.id, childText.trim())
    setChildText('')
    setShowAddChild(false)
  }

  return (
    <li>
      <div
        className="flex items-center gap-2 group rounded-xl px-3 py-2.5 hover:bg-gray-50 transition-colors"
        style={{ paddingLeft: `${12 + depth * 20}px` }}
      >
        <button
          onClick={() => onToggle(item.id, !item.checked)}
          className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
            item.checked
              ? 'bg-indigo-600 border-indigo-600'
              : 'border-gray-300 hover:border-indigo-400'
          }`}
        >
          {item.checked && (
            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        <span className={`flex-1 text-sm ${item.checked ? 'line-through text-gray-400' : 'text-gray-900'}`}>
          {item.text}
        </span>

        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => setShowAddChild(!showAddChild)}
            title="Add sub-item"
            className="p-1 text-gray-400 hover:text-indigo-600 rounded-lg"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
          <button
            onClick={() => onDelete(item.id)}
            title="Delete"
            className="p-1 text-gray-400 hover:text-red-500 rounded-lg"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {showAddChild && (
        <form
          onSubmit={submitChild}
          className="flex gap-2 mt-1 mb-1"
          style={{ paddingLeft: `${12 + (depth + 1) * 20}px`, paddingRight: '12px' }}
        >
          <input
            autoFocus
            type="text"
            placeholder="Sub-item…"
            value={childText}
            onChange={e => setChildText(e.target.value)}
            onKeyDown={e => e.key === 'Escape' && setShowAddChild(false)}
            className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!childText.trim()}
            className="bg-indigo-600 text-white rounded-xl px-3 py-2 text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            Add
          </button>
        </form>
      )}

      {children.length > 0 && (
        <ul>
          {children.map(child => (
            <ItemRow
              key={child.id}
              item={child}
              allItems={allItems}
              listId={listId}
              depth={depth + 1}
              onToggle={onToggle}
              onDelete={onDelete}
              onAddChild={onAddChild}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
