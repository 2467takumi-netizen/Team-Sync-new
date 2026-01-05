'use client';

import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';

export default function App() {
  // --- 1. 全ステートの定義 ---
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [appState, setAppState] = useState<
    'loading' | 'auth' | 'nickname-setup' | 'main'
  >('loading');
  const [mounted, setMounted] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [viewMode, setViewMode] = useState<
    'tasks' | 'friends' | 'activity' | 'profile'
  >('tasks');
  const [isMyTasksMode, setIsMyTasksMode] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState<any>(null);
  const [projectMembers, setProjectMembers] = useState<any[]>([]);
  const [todos, setTodos] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);

  const [newTask, setNewTask] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editGoal, setEditGoal] = useState('');
  const [editStatus, setEditStatus] = useState('');

  // --- 2. 初期化 ---
  useEffect(() => {
    setMounted(true);
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser(session.user);
        fetchInitialData(session.user.id);
      } else {
        setAppState('auth');
      }
    });
    return () => clearInterval(timer);
  }, []);

  const fetchInitialData = async (uid: string) => {
    const { data: prof } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .single();
    if (!prof?.nickname) setAppState('nickname-setup');
    else {
      setProfile(prof);
      setEditNickname(prof.nickname);
      setEditGoal(prof.goal || '');
      setEditStatus(prof.status_message || '');
      setAppState('main');
      await fetchProjects(uid);
      await fetchActivities();
    }
  };

  const fetchProjects = async (uid: string) => {
    const { data: mData } = await supabase
      .from('project_members')
      .select('project_id')
      .eq('user_id', uid);
    const pIds = mData?.map((m) => m.project_id) || [];
    const { data } = await supabase
      .from('projects')
      .select('*')
      .in('id', pIds)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true });
    setProjects(data || []);
  };

  const fetchTodos = async (pId: string) => {
    const { data } = await supabase
      .from('todos')
      .select('*')
      .eq('project_id', pId)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true });
    setTodos(data || []);
  };

  const loadProject = async (p: any) => {
    setIsMyTasksMode(false);
    setViewMode('tasks');
    setSelectedProject(p);
    await fetchTodos(p.id);
    const { data: m } = await supabase
      .from('project_members')
      .select('user_id, role, profiles(*)')
      .eq('project_id', p.id);
    setProjectMembers(m || []);
  };

  const loadMyTasks = async () => {
    setIsMyTasksMode(true);
    setViewMode('tasks');
    setSelectedProject(null);
    const { data } = await supabase
      .from('todos')
      .select('*, projects!inner(name)')
      .eq('assigned_to', user.id)
      .eq('completed', false)
      .is('deleted_at', null)
      .order('due_date', { ascending: true });
    setTodos(data || []);
  };

  // --- 3. タスク完了（不具合対策：最小限のデータで送信） ---
  const toggleTodo = async (todo: any) => {
    const nextStatus = !todo.completed;
    setTodos(
      todos.map((t) => (t.id === todo.id ? { ...t, completed: nextStatus } : t))
    );

    const { error } = await supabase
      .from('todos')
      .update({ completed: nextStatus })
      .eq('id', todo.id);
    if (error) {
      alert(`保存エラー: ${error.message}`);
      if (isMyTasksMode) loadMyTasks();
      else if (selectedProject) fetchTodos(selectedProject.id);
    } else {
      fetchActivities();
    }
  };

  // --- 4. 並び替え・管理ロジック ---
  const moveTodo = async (currentTodo: any, direction: 'up' | 'down') => {
    const sameLevel = todos.filter(
      (t) => t.parent_id === currentTodo.parent_id
    );
    const index = sameLevel.findIndex((t) => t.id === currentTodo.id);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= sameLevel.length) return;
    const newO = [...sameLevel];
    [newO[index], newO[target]] = [newO[target], newO[index]];
    for (let i = 0; i < newO.length; i++)
      await supabase
        .from('todos')
        .update({ sort_order: i })
        .eq('id', newO[i].id);
    if (selectedProject) fetchTodos(selectedProject.id);
  };

  const fetchActivities = async () => {
    const { data } = await supabase
      .from('todos')
      .select('*, projects(name), profiles:assigned_to(nickname)')
      .eq('completed', true)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .limit(10);
    setActivities(data || []);
  };

  // --- 5. タスク描画 ---
  const renderTask = (t: any) => (
    <div key={t.id} className="flex flex-col mb-1">
      <div
        className={`bg-white rounded-xl border border-slate-100 p-3 flex items-center justify-between group transition-all ${
          t.completed
            ? 'opacity-50 grayscale shadow-none'
            : 'shadow-sm hover:border-blue-200'
        }`}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0 text-left">
          <input
            type="checkbox"
            checked={!!t.completed}
            onChange={() => toggleTodo(t)}
            className="w-5 h-5 accent-blue-600 rounded-full cursor-pointer shrink-0"
          />
          <div className="flex flex-col min-w-0">
            <p
              className={`text-xs font-bold truncate ${
                t.completed ? 'line-through text-slate-300' : 'text-slate-700'
              }`}
            >
              {t.text}
            </p>
            <div className="flex gap-2 items-center flex-wrap">
              {t.due_date && (
                <span className="text-[8px] font-bold text-red-500 bg-red-50 px-1 rounded">
                  ⏰ {t.due_date.replace('T', ' ')}
                </span>
              )}
              {t.link_url && (
                <a
                  href={t.link_url}
                  target="_blank"
                  className="text-[8px] font-black text-blue-600 bg-blue-50 px-1 rounded"
                >
                  URL 🔗
                </a>
              )}
              {isMyTasksMode && (
                <span className="text-[8px] text-blue-400 font-black uppercase">
                  PJ: {t.projects?.name}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isMyTasksMode && (
            <div className="flex flex-col -space-y-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={() => moveTodo(t, 'up')}
                className="text-[10px] text-slate-400"
              >
                ▲
              </button>
              <button
                onClick={() => moveTodo(t, 'down')}
                className="text-[10px] text-slate-400"
              >
                ▼
              </button>
            </div>
          )}
          {!isMyTasksMode && (
            <select
              value={t.assigned_to || ''}
              onChange={async (e) => {
                await supabase
                  .from('todos')
                  .update({ assigned_to: e.target.value || null })
                  .eq('id', t.id);
                fetchTodos(selectedProject.id);
              }}
              className="text-[8px] font-black bg-slate-50 rounded-full px-2 py-0.5 border-none outline-none text-slate-400 cursor-pointer"
            >
              <option value="">未割当</option>
              {projectMembers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.profiles?.nickname}
                </option>
              ))}
            </select>
          )}
          {!t.completed && !isMyTasksMode && (
            <button
              onClick={async () => {
                const n = prompt('細分化内容');
                if (n) {
                  await supabase
                    .from('todos')
                    .insert([
                      {
                        text: n,
                        project_id: selectedProject.id,
                        parent_id: t.id,
                        sort_order: 999,
                        completed: false,
                      },
                    ]);
                  fetchTodos(selectedProject.id);
                }
              }}
              className="text-[8px] font-black bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full uppercase"
            >
              Sub
            </button>
          )}
          <button
            onClick={async () => {
              if (confirm('削除？')) {
                await supabase.from('todos').delete().eq('id', t.id);
                if (isMyTasksMode) loadMyTasks();
                else fetchTodos(selectedProject.id);
              }
            }}
            className="text-slate-200 hover:text-red-500 font-bold px-1 text-lg transition-colors"
          >
            ×
          </button>
        </div>
      </div>
      <div className="border-l border-slate-100 ml-3 text-left">
        {todos
          .filter((child) => child.parent_id === t.id)
          .map((child) => renderTask(child))}
      </div>
    </div>
  );

  // --- 6. 認証・プロフ・サイドバーなどの全UI（復旧） ---
  if (appState === 'auth')
    return (
      <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
        <div className="max-w-xs w-full bg-white p-8 rounded-[2rem] shadow-2xl text-center space-y-4">
          <h1 className="text-xl font-black italic uppercase text-slate-900 tracking-tighter">
            Team Sync
          </h1>
          <div className="space-y-2 text-left">
            <input
              placeholder="Email"
              className="w-full bg-slate-50 p-3 rounded-xl border text-slate-900 text-sm outline-none"
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              placeholder="Password"
              className="w-full bg-slate-50 p-3 rounded-xl border text-slate-900 text-sm outline-none"
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button
            onClick={async () => {
              const authF =
                authMode === 'login'
                  ? supabase.auth.signInWithPassword
                  : supabase.auth.signUp;
              const { error } = await authF.call(supabase.auth, {
                email,
                password,
              });
              if (error) alert(error.message);
              else window.location.reload();
            }}
            className="w-full bg-[#0F172A] text-white p-3 rounded-xl font-black uppercase text-xs shadow-lg"
          >
            Go
          </button>
          <button
            onClick={() =>
              setAuthMode(authMode === 'login' ? 'signup' : 'login')
            }
            className="text-[10px] font-bold text-blue-500 underline uppercase tracking-widest"
          >
            {authMode === 'login' ? 'Signup' : 'Login'}
          </button>
        </div>
      </div>
    );

  if (appState === 'nickname-setup')
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900">
        <div className="max-w-md w-full bg-white p-12 rounded-[2.5rem] shadow-2xl text-center">
          <h2 className="text-2xl font-black uppercase mb-8 italic text-left">
            Profile Setup
          </h2>
          <input
            value={editNickname}
            onChange={(e) => setEditNickname(e.target.value)}
            placeholder="名前"
            className="w-full text-left text-2xl font-black border-b-2 mb-10 outline-none p-2"
          />
          <button
            onClick={async () => {
              if (!editNickname) return;
              await supabase
                .from('profiles')
                .upsert({
                  id: user.id,
                  nickname: editNickname,
                  email: user.email,
                });
              window.location.reload();
            }}
            className="w-full bg-blue-600 text-white p-5 rounded-2xl font-black uppercase shadow-xl"
          >
            Start Sync
          </button>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-900 font-sans overflow-hidden text-left">
      {/* サイドバー復旧 */}
      <aside className="w-64 md:w-72 bg-[#0F172A] text-white p-6 flex flex-col shrink-0 border-r border-slate-800 shadow-xl z-50 text-left">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-lg font-black italic text-blue-400 uppercase tracking-tighter">
            Team Sync
          </h1>
          <button
            onClick={() => {
              setViewMode('profile');
              setSelectedProject(null);
              setIsMyTasksMode(false);
            }}
            className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-[10px] font-black uppercase hover:scale-110 transition-transform shadow-md"
          >
            {profile?.nickname?.[0]}
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto scrollbar-hide text-left">
          <button
            onClick={loadMyTasks}
            className={`w-full p-3 rounded-xl text-xs font-black flex items-center gap-3 transition-all ${
              isMyTasksMode
                ? 'bg-indigo-600 shadow-md text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            👤 MY TASKS
          </button>
          <p className="text-[9px] text-slate-600 font-black px-2 mt-6 mb-1 uppercase tracking-widest">
            Workspace
          </p>
          <div className="space-y-1">
            {projects.map((p, i) => (
              <button
                key={p.id}
                onClick={() => loadProject(p)}
                className={`w-full text-left p-3 rounded-xl text-xs font-bold truncate flex items-center gap-3 ${
                  selectedProject?.id === p.id && !isMyTasksMode
                    ? 'bg-blue-600 shadow-md text-white'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
              >
                📁 {p.name}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              setViewMode('activity');
              setIsMyTasksMode(false);
              setSelectedProject(null);
              fetchActivities();
            }}
            className={`w-full p-3 rounded-xl text-xs font-black mt-6 flex items-center gap-3 transition-all ${
              viewMode === 'activity'
                ? 'bg-orange-500 shadow-md text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            ⚡ ACTIVITY
          </button>
          <button
            onClick={() => {
              setViewMode('friends');
              setIsMyTasksMode(false);
              setSelectedProject(null);
              supabase
                .from('profiles')
                .select('*')
                .neq('id', user.id)
                .limit(10)
                .then(({ data }) => setFriends(data || []));
            }}
            className={`w-full p-3 rounded-xl text-xs font-black flex items-center gap-3 transition-all ${
              viewMode === 'friends'
                ? 'bg-pink-600 shadow-md text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            🤝 FRIENDS
          </button>
        </nav>
        <div className="mt-6 pt-6 border-t border-slate-800 space-y-2 text-left">
          <button
            onClick={async () => {
              const n = prompt('PJ名');
              if (n) {
                const { data } = await supabase
                  .from('projects')
                  .insert([{ name: n, sort_order: 999 }])
                  .select()
                  .single();
                if (data) {
                  await supabase
                    .from('project_members')
                    .insert([
                      { project_id: data.id, user_id: user.id, role: '管理者' },
                    ]);
                  fetchProjects(user.id);
                  loadProject(data);
                }
              }
            }}
            className="w-full border border-dashed border-slate-700 p-3 rounded-xl text-[9px] font-black text-slate-500 hover:text-slate-300 uppercase transition-all"
          >
            + NEW PJ
          </button>
          <button
            onClick={async () => {
              const c = prompt('招待ID(UUID)を入力');
              if (c) {
                const { error } = await supabase
                  .from('project_members')
                  .insert([{ project_id: c, user_id: user.id, role: '一般' }]);
                if (!error) {
                  fetchProjects(user.id);
                  alert('参加成功');
                } else alert('IDエラー');
              }
            }}
            className="w-full text-left px-2 text-[9px] font-bold text-blue-400 underline uppercase tracking-widest"
          >
            ＋ JOIN WITH ID
          </button>
          <button
            onClick={() =>
              supabase.auth.signOut().then(() => window.location.reload())
            }
            className="w-full p-2 text-red-500 text-[9px] font-black uppercase text-left opacity-60 hover:opacity-100 transition-all border-t border-slate-800 pt-4 mt-2"
          >
            Logout 👋
          </button>
        </div>
      </aside>

      {/* メイン画面復旧 */}
      <main className="flex-1 overflow-y-auto p-8 md:p-12 bg-white text-left text-slate-900">
        <div className="max-w-4xl mx-auto">
          <div className="flex justify-between items-center mb-8 pb-6 border-b border-slate-50 text-left text-slate-900">
            <h2 className="text-3xl font-black italic uppercase leading-none">
              {isMyTasksMode
                ? 'My Tasks'
                : selectedProject
                ? selectedProject.name
                : viewMode.toUpperCase()}
            </h2>
            {mounted && (
              <div className="text-right text-slate-300 font-black italic uppercase leading-none">
                <p className="text-[9px] tracking-widest mb-1">
                  {currentTime.toLocaleDateString()}
                </p>
                <p className="text-xl tracking-tighter text-slate-800">
                  {currentTime.toLocaleTimeString()}
                </p>
              </div>
            )}
          </div>

          {viewMode === 'profile' ? (
            <div className="animate-in slide-in-from-bottom-4 text-left text-slate-900">
              <h2 className="text-4xl font-black italic uppercase mb-8 tracking-tighter">
                My Profile
              </h2>
              <div className="bg-slate-50 p-8 rounded-[2.5rem] border border-slate-100 shadow-inner space-y-6">
                <div>
                  <p className="text-[9px] font-black text-blue-500 uppercase tracking-widest mb-1">
                    Nickname
                  </p>
                  <input
                    value={editNickname}
                    onChange={(e) => setEditNickname(e.target.value)}
                    className="w-full bg-white p-4 rounded-xl border border-slate-200 font-black outline-none text-slate-900"
                  />
                </div>
                <div>
                  <p className="text-[9px] font-black text-blue-500 uppercase tracking-widest mb-1">
                    Goal
                  </p>
                  <input
                    value={editGoal}
                    onChange={(e) => setEditGoal(e.target.value)}
                    placeholder="今の目標"
                    className="w-full bg-white p-4 rounded-xl border border-slate-200 font-bold outline-none text-slate-900"
                  />
                </div>
                <div>
                  <p className="text-[9px] font-black text-blue-500 uppercase tracking-widest mb-1">
                    Status
                  </p>
                  <textarea
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    placeholder="ひとこと"
                    className="w-full bg-white p-4 rounded-xl border border-slate-200 text-sm h-24 outline-none resize-none text-slate-900"
                  />
                </div>
                <button
                  onClick={async () => {
                    await supabase
                      .from('profiles')
                      .upsert({
                        id: user.id,
                        nickname: editNickname,
                        goal: editGoal,
                        status_message: editStatus,
                        updated_at: new Date(),
                      });
                    alert('保存しました！');
                    fetchInitialData(user.id);
                    setViewMode('tasks');
                  }}
                  className="bg-[#0F172A] text-white px-10 py-4 rounded-2xl font-black uppercase text-xs shadow-lg"
                >
                  Save Profile
                </button>
              </div>
            </div>
          ) : viewMode === 'friends' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left text-slate-900">
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm text-left text-slate-900"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-10 h-10 rounded-full bg-pink-100 text-pink-600 flex items-center justify-center font-black text-xs uppercase">
                      {f.nickname?.[0]}
                    </div>
                    <span className="font-black text-slate-800 text-lg">
                      {f.nickname}
                    </span>
                  </div>
                  {f.goal && (
                    <p className="text-[11px] font-bold text-slate-500 bg-slate-50 p-3 rounded-xl italic">
                      🎯 {f.goal}
                    </p>
                  )}
                  {f.status_message && (
                    <p className="text-xs text-slate-400 font-medium px-1 mt-2 italic">
                      💬 「{f.status_message}」
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : selectedProject || isMyTasksMode ? (
            <div className="animate-in fade-in text-left text-slate-900">
              {selectedProject && (
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(selectedProject.id);
                        alert('IDコピー完了');
                      }}
                      className="bg-blue-50 text-blue-600 px-3 py-1.5 rounded-full font-black text-[9px] uppercase shadow-sm"
                    >
                      Invite ID🔗
                    </button>
                    <div
                      onClick={() => setIsMemberModalOpen(true)}
                      className="flex -space-x-2 cursor-pointer transition-all"
                    >
                      {projectMembers.slice(0, 5).map((m, i) => (
                        <div
                          key={i}
                          className="w-6 h-6 rounded-full bg-blue-600 border-2 border-white flex items-center justify-center text-[8px] font-black text-white uppercase shadow-md"
                        >
                          {m.profiles?.nickname?.[0]}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-4">
                    {projectMembers.find((m) => m.user_id === user.id)?.role ===
                      '管理者' && (
                      <button
                        onClick={async () => {
                          if (confirm('PJ削除？')) {
                            await supabase
                              .from('projects')
                              .update({ deleted_at: new Date() })
                              .eq('id', selectedProject.id);
                            fetchProjects(user.id);
                            setSelectedProject(null);
                          }
                        }}
                        className="text-[10px] font-black text-red-300 hover:text-red-500 uppercase transition-colors"
                      >
                        Delete PJ
                      </button>
                    )}
                  </div>
                </div>
              )}
              {/* タスク追加ボタン復活 */}
              {!isMyTasksMode && (
                <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 mb-8 shadow-inner text-left text-slate-900">
                  <input
                    value={newTask}
                    onChange={(e) => setNewTask(e.target.value)}
                    placeholder="新しいタスクを入力..."
                    className="w-full text-xl font-black border-none bg-transparent mb-4 outline-none text-slate-800"
                  />
                  <div className="flex flex-col md:flex-row gap-2">
                    <input
                      type="datetime-local"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      className="bg-white p-3 rounded-xl text-[9px] font-bold border flex-1 text-slate-900 shadow-sm"
                    />
                    <input
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder="URL Link"
                      className="bg-white p-3 rounded-xl text-[9px] font-bold border flex-1 text-slate-900 shadow-sm"
                    />
                    <button
                      onClick={async () => {
                        if (!newTask) return;
                        await supabase
                          .from('todos')
                          .insert([
                            {
                              text: newTask,
                              project_id: selectedProject.id,
                              assigned_to: user.id,
                              due_date: newDueDate || null,
                              link_url: newLinkUrl || null,
                              sort_order: 999,
                              completed: false,
                            },
                          ]);
                        setNewTask('');
                        setNewDueDate('');
                        setNewLinkUrl('');
                        fetchTodos(selectedProject.id);
                      }}
                      className="bg-[#0F172A] text-white px-8 py-3 rounded-xl font-black uppercase text-[10px] shadow-lg"
                    >
                      Add Task
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-6">
                <div>
                  <p className="text-[10px] font-black text-blue-500 uppercase tracking-widest mb-4">
                    Active Tasks
                  </p>
                  <div className="space-y-1">
                    {todos
                      .filter((t) => !t.parent_id && !t.completed)
                      .map((t) => renderTask(t))}
                  </div>
                </div>
                <div className="pt-10 opacity-60">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">
                    Completed
                  </p>
                  <div className="space-y-1">
                    {todos
                      .filter((t) => !t.parent_id && t.completed)
                      .map((t) => renderTask(t))}
                  </div>
                </div>
              </div>
            </div>
          ) : viewMode === 'activity' ? (
            <div className="space-y-4">
              {activities.map((a) => (
                <div
                  key={a.id}
                  className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex items-center gap-4 text-left shadow-sm text-slate-900"
                >
                  <div className="w-8 h-8 rounded-full bg-orange-500 flex items-center justify-center text-white font-black text-sm shadow-inner">
                    ✓
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold">
                      <span className="text-orange-600">
                        {a.profiles?.nickname || '誰か'}
                      </span>{' '}
                      が完了
                    </p>
                    <p className="text-xs text-slate-500 italic truncate">
                      「{a.text}」
                    </p>
                    <p className="text-[8px] text-slate-300 font-black uppercase mt-1 tracking-widest text-left">
                      PJ: {a.projects?.name}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center opacity-[0.03] select-none text-center mt-20 pointer-events-none text-left">
              <h2 className="text-[12rem] font-black italic uppercase tracking-tighter leading-none text-left">
                Sync
              </h2>
            </div>
          )}
        </div>
      </main>

      {/* メンバーモーダル復旧 */}
      {isMemberModalOpen && (
        <div
          className="fixed inset-0 z-[999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 text-left"
          onClick={() => setIsMemberModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl p-8 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-2xl font-black italic mb-6 uppercase tracking-tighter text-left text-slate-900">
              Members
            </h3>
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2 scrollbar-hide text-slate-900 text-left">
              {projectMembers.map((m) => (
                <div
                  key={m.user_id}
                  className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between text-slate-900 text-left">
                    <span className="font-black text-slate-800 text-left">
                      {m.profiles?.nickname}
                    </span>
                    <div className="flex gap-2">
                      <span className="text-[8px] font-black text-blue-500 bg-blue-50 px-2 py-0.5 rounded-full uppercase">
                        {m.role}
                      </span>
                      {projectMembers.find((x) => x.user_id === user.id)
                        ?.role === '管理者' &&
                        m.user_id !== user.id && (
                          <button
                            onClick={async () => {
                              if (confirm('追放？')) {
                                await supabase
                                  .from('project_members')
                                  .delete()
                                  .eq('project_id', selectedProject.id)
                                  .eq('user_id', m.user_id);
                                loadProject(selectedProject);
                              }
                            }}
                            className="text-[10px] font-black text-red-400 uppercase"
                          >
                            Kick
                          </button>
                        )}
                    </div>
                  </div>
                  {m.profiles?.goal && (
                    <p className="text-[9px] font-bold text-slate-500 italic bg-white p-2 rounded-lg border border-slate-100 text-left">
                      🎯 {m.profiles?.goal}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
