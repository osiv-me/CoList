import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import ItemRow from '../components/items/ItemRow'

export default function ListDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [list, setList] = useState(null)
  const [items, setItems] = useState([])
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [newItemText, setNewItemText] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteError, setInviteError] = useState(null)
  const [inviting, setInviting] = useState(false)
  const [toast, setToast] = useState(null)
  const [toastKey, setToastKey] = useState(0)
  const toastTimer = useRef(null)

  function showError(msg) {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast(msg)
    setToastKey(k => k + 1)
    toastTimer.current = setTimeout(() => setToast(null), 4000)
  }

  const fetchItems = useCallback(async () => {
    const { data } = await supabase
      .from('items')
      .select('*')
      .eq('list_id', id)
      .order('position', { ascending: true })
    if (data) setItems(data)
  }, [id])

  const fetchMembers = useCallback(async () => {
    const { data: memberData } = await supabase
      .from('list_members')
      .select('user_id, role')
      .eq('list_id', id)

    if (!memberData) return

    const { data: profileData } = await supabase
      .from('profiles')
      .select('id, email')
      .in('id', memberData.map(m => m.user_id))

    setMembers(memberData.map(m => ({
      ...m,
      email: profileData?.find(p => p.id === m.user_id)?.email ?? '',
    })))
  }, [id])

  useEffect(() => {
    async function init() {
      const { data: listData } = await supabase
        .from('lists')
        .select('*')
        .eq('id', id)
        .single()

      if (!listData) { navigate('/'); return }
      setList(listData)

      await Promise.all([fetchMembers(), fetchItems()])
      setLoading(false)
    }

    init()

    const channel = supabase
      .channel(`list-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `list_id=eq.${id}` }, fetchItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [id, fetchItems, fetchMembers, navigate])

  // ── Optimistic mutations ──────────────────────────────────

  function handleToggleItem(itemId, newChecked) {
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, checked: newChecked } : i))
    supabase.from('items').update({ checked: newChecked }).eq('id', itemId).then(({ error }) => {
      if (error) {
        setItems(prev => prev.map(i => i.id === itemId ? { ...i, checked: !newChecked } : i))
        showError('Failed to update item')
      }
    })
  }

  function handleDeleteItem(itemId) {
    const snapshot = items
    setItems(prev => {
      const toRemove = new Set()
      const collect = (id) => {
        toRemove.add(id)
        prev.filter(i => i.parent_id === id).forEach(child => collect(child.id))
      }
      collect(itemId)
      return prev.filter(i => !toRemove.has(i.id))
    })
    supabase.from('items').delete().eq('id', itemId).then(({ error }) => {
      if (error) {
        setItems(snapshot)
        showError('Failed to delete item')
      }
    })
  }

  function handleAddChild(parentId, text) {
    const tempId = crypto.randomUUID()
    const maxPos = items
      .filter(i => i.parent_id === parentId)
      .reduce((m, i) => Math.max(m, i.position ?? 0), 0)
    const optimistic = { id: tempId, list_id: id, parent_id: parentId, text, checked: false, position: maxPos + 1, created_at: new Date().toISOString() }

    setItems(prev => [...prev, optimistic])

    supabase.from('items').insert({
      list_id: id, text, checked: false, parent_id: parentId, position: maxPos + 1,
    }).select().single().then(({ data, error }) => {
      if (error) {
        setItems(prev => prev.filter(i => i.id !== tempId))
        showError('Failed to add item')
      } else if (data) {
        setItems(prev => prev.map(i => i.id === tempId ? data : i))
      }
    })
  }

  async function addItem(e) {
    e.preventDefault()
    if (!newItemText.trim()) return
    const text = newItemText.trim()
    setNewItemText('')

    const tempId = crypto.randomUUID()
    const maxPos = items.filter(i => !i.parent_id).reduce((m, i) => Math.max(m, i.position ?? 0), 0)
    const optimistic = { id: tempId, list_id: id, parent_id: null, text, checked: false, position: maxPos + 1, created_at: new Date().toISOString() }

    setItems(prev => [...prev, optimistic])

    const { data, error } = await supabase.from('items').insert({
      list_id: id, text, checked: false, parent_id: null, position: maxPos + 1,
    }).select().single()

    if (error) {
      setItems(prev => prev.filter(i => i.id !== tempId))
      showError('Failed to add item')
    } else if (data) {
      setItems(prev => prev.map(i => i.id === tempId ? data : i))
    }
  }

  async function inviteUser(e) {
    e.preventDefault()
    setInviting(true)
    setInviteError(null)

    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', inviteEmail.trim().toLowerCase())
      .single()

    if (!profile) {
      setInviteError('No user found with that email.')
      setInviting(false)
      return
    }

    const { error } = await supabase.from('list_members').insert({
      list_id: id, user_id: profile.id, role: 'member',
    })

    if (error) {
      setInviteError(error.code === '23505' ? 'User already has access.' : error.message)
    } else {
      setInviteEmail('')
      setShowInvite(false)
      await fetchMembers()
    }

    setInviting(false)
  }

  const rootItems = items.filter(i => !i.parent_id)

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-gray-400 hover:text-gray-600">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h2 className="text-xl font-semibold text-gray-900">{list?.name}</h2>
        </div>
        <button
          onClick={() => setShowInvite(!showInvite)}
          className="text-sm text-indigo-600 hover:text-indigo-800 font-medium"
        >
          + Invite
        </button>
      </div>

      {showInvite && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-3">
          <p className="text-sm font-medium text-indigo-900">Invite by email</p>
          <form onSubmit={inviteUser} className="flex gap-2">
            <input
              type="email"
              placeholder="user@example.com"
              value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
              required
              className="flex-1 border border-indigo-300 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={inviting}
              className="bg-indigo-600 text-white rounded-xl px-3 py-2 text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {inviting ? '…' : 'Invite'}
            </button>
          </form>
          {inviteError && <p className="text-sm text-red-600">{inviteError}</p>}
          {members.length > 0 && (
            <div className="pt-1">
              <p className="text-xs text-indigo-700 mb-1 font-medium">Members</p>
              <ul className="space-y-1">
                {members.map(m => (
                  <li key={m.user_id} className="text-xs text-indigo-800 flex items-center gap-1">
                    <span>{m.email}</span>
                    {m.role === 'owner' && <span className="text-indigo-400">(owner)</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <form onSubmit={addItem} className="flex gap-2">
        <input
          type="text"
          placeholder="Add item…"
          value={newItemText}
          onChange={e => setNewItemText(e.target.value)}
          className="flex-1 border border-gray-300 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
        />
        <button
          type="submit"
          disabled={!newItemText.trim()}
          className="bg-indigo-600 text-white rounded-xl px-4 py-2.5 text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
        >
          Add
        </button>
      </form>

      {rootItems.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p>No items yet. Add one above.</p>
        </div>
      ) : (
        <ul className="space-y-1">
          {rootItems.map(item => (
            <ItemRow
              key={item.id}
              item={item}
              allItems={items}
              listId={id}
              depth={0}
              onToggle={handleToggleItem}
              onDelete={handleDeleteItem}
              onAddChild={handleAddChild}
            />
          ))}
        </ul>
      )}

      {toast && (
        <div key={toastKey} className="toast-animate fixed bottom-6 left-1/2 z-50 bg-red-600 text-white px-4 py-2.5 rounded-xl text-sm shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  )
}
