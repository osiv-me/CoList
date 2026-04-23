import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

export default function ListsPage() {
  const { user } = useAuth()
  const [lists, setLists] = useState([])
  const [loading, setLoading] = useState(true)
  const [newListName, setNewListName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    fetchLists()

    const channel = supabase
      .channel('lists-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'list_members', filter: `user_id=eq.${user.id}` }, fetchLists)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lists' }, fetchLists)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [user.id])

  async function fetchLists() {
    const { data } = await supabase
      .from('list_members')
      .select('role, lists(id, name, created_at)')
      .eq('user_id', user.id)
      .order('created_at', { foreignTable: 'lists', ascending: false })

    if (data) setLists(data.map(row => ({ ...row.lists, role: row.role })))
    setLoading(false)
  }

  async function createList(e) {
    e.preventDefault()
    if (!newListName.trim()) return
    setCreating(true)

    const { data: list } = await supabase
      .rpc('create_list', { list_name: newListName.trim() })

    if (list) await fetchLists()

    setNewListName('')
    setCreating(false)
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <form onSubmit={createList} className="flex gap-2">
        <input
          type="text"
          placeholder="New list name…"
          value={newListName}
          onChange={e => setNewListName(e.target.value)}
          className="flex-1 border border-gray-300 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
        />
        <button
          type="submit"
          disabled={creating || !newListName.trim()}
          className="bg-indigo-600 text-white rounded-xl px-4 py-2.5 text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
        >
          Create
        </button>
      </form>

      {lists.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg">No lists yet</p>
          <p className="text-sm mt-1">Create your first list above</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {lists.map(list => (
            <li key={list.id}>
              <Link
                to={`/lists/${list.id}`}
                className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-3.5 hover:border-indigo-300 hover:shadow-sm transition-all"
              >
                <span className="font-medium text-gray-900">{list.name}</span>
                <div className="flex items-center gap-2">
                  {list.role !== 'owner' && (
                    <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">shared</span>
                  )}
                  <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
