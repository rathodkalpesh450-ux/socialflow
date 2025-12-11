import React, { useState, useEffect } from 'react';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import { Uploader } from './components/Uploader';
import PostEditor from './components/PostEditor';
import Login from './components/Login';
import PageSelector from './components/PageSelector';
import { Post, PostStatus, MediaType, AuthState, FBPage, MediaItem, CopyrightAnalysis, UploadItemData } from './types';
import { generateStaggeredTimes } from './services/schedulerService';
import { loginWithFacebook, connectPage, logout } from './services/facebookService';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [posts, setPosts] = useState<Post[]>([]);
  
  // Auth State
  const [auth, setAuth] = useState<AuthState>({
    isAuthenticated: false,
    user: null,
    connectedPage: null,
    isLoading: false
  });
  
  // Available pages to select from
  const [availablePages, setAvailablePages] = useState<FBPage[]>([]);

  const handleLogin = async () => {
    setAuth(prev => ({ ...prev, isLoading: true }));
    try {
      const { user, pages } = await loginWithFacebook();
      setAuth(prev => ({ 
        ...prev, 
        isAuthenticated: true, 
        user, 
        isLoading: false 
      }));
      setAvailablePages(pages);
    } catch (e) {
      console.error(e);
      setAuth(prev => ({ ...prev, isLoading: false }));
    }
  };

  const handlePageSelect = async (page: FBPage) => {
    setAuth(prev => ({ ...prev, isLoading: true }));
    try {
      await connectPage(page);
      setAuth(prev => ({ 
        ...prev, 
        connectedPage: page, 
        isLoading: false 
      }));
    } catch (e) {
      console.error(e);
      setAuth(prev => ({ ...prev, isLoading: false }));
    }
  };

  const handleLogout = async () => {
    await logout();
    setAuth({
        isAuthenticated: false,
        user: null,
        connectedPage: null,
        isLoading: false
    });
    setAvailablePages([]);
  };

  const handleUpload = (data: { items?: UploadItemData[], type: MediaType, caption: string, hashtags: string[], scheduledAt: string }) => {
    const { items, type, caption, hashtags, scheduledAt } = data;
    const newPosts: Post[] = [];
    const authorId = auth.user?.id || 'unknown';
    const baseSchedule = {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        isRecurring: false
    };

    // Helper to create a single post
    const createPost = (mediaItems: MediaItem[], specificTime?: string, specificCaption?: string, specificHashtags?: string[]): Post => ({
        id: Math.random().toString(36).substr(2, 9),
        caption: specificCaption || caption, // Prefer specific, fallback to global
        hashtags: specificHashtags || hashtags,
        media: mediaItems,
        status: PostStatus.DRAFT,
        schedule: {
            ...baseSchedule,
            scheduledAt: specificTime || scheduledAt || new Date().toISOString()
        },
        aiAnalysis: {},
        authorId
    });

    if (type === MediaType.TEXT) {
        // Create single text post
        newPosts.push(createPost([], scheduledAt));
    } else if (items && items.length > 0) {
        // Create a post for each file (Bulk Mode)
        items.forEach(item => {
            const mediaItem: MediaItem = {
                id: Math.random().toString(36).substr(2, 9),
                file: item.file,
                previewUrl: URL.createObjectURL(item.file),
                type: type,
                copyrightAnalysis: item.copyright // Persist copyright info
            };
            // Use item specific schedule/caption/hashtags if available
            newPosts.push(createPost([mediaItem], item.scheduledAt, item.caption, item.hashtags));
        });
    }

    if (!scheduledAt && (!items || !items[0]?.scheduledAt)) {
        const start = new Date();
        start.setHours(start.getHours() + 1);
        const times = generateStaggeredTimes(start, newPosts.length, 3);
        newPosts.forEach((post, idx) => {
            if(times[idx]) post.schedule.scheduledAt = times[idx].toISOString();
        });
    }

    setPosts(prev => [...prev, ...newPosts]);
    setActiveTab('calendar');
  };

  const handleUpdatePost = (updated: Post) => {
    setPosts(posts.map(p => p.id === updated.id ? updated : p));
  };

  const handleDeletePost = (id: string) => {
    setPosts(posts.filter(p => p.id !== id));
  };

  // 1. Show Login Screen if not authenticated
  if (!auth.isAuthenticated) {
    return <Login onLogin={handleLogin} isLoading={auth.isLoading} />;
  }

  // 2. Show Page Selector if authenticated but no page connected
  if (auth.isAuthenticated && !auth.connectedPage) {
    return (
      <PageSelector 
        user={auth.user!} 
        pages={availablePages} 
        onSelectPage={handlePageSelect} 
        isLoading={auth.isLoading} 
      />
    );
  }

  // 3. Main App Content
  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard posts={posts} />;
      case 'upload':
        // Uploader will now pass { items: ... } structure
        return <Uploader onUpload={handleUpload} onCSVUpload={() => alert('CSV Parser handled inside Uploader')} />;
      case 'calendar':
        return (
            <div className="space-y-6">
                <div className="flex justify-between items-center">
                    <h2 className="text-2xl font-bold text-slate-800">Content Calendar</h2>
                    <button className="bg-primary text-white px-4 py-2 rounded-lg hover:bg-blue-600 transition flex items-center shadow-sm">
                       Sync with {auth.connectedPage?.name}
                    </button>
                </div>
                <div className="space-y-2">
                    {posts.length > 0 ? (
                      posts.sort((a,b) => new Date(a.schedule.scheduledAt).getTime() - new Date(b.schedule.scheduledAt).getTime()).map(post => (
                          <PostEditor 
                              key={post.id} 
                              post={post} 
                              allPosts={posts}
                              onUpdate={handleUpdatePost} 
                              onDelete={handleDeletePost} 
                          />
                      ))
                    ) : (
                        <div className="text-center py-20 bg-white rounded-xl border border-slate-200 border-dashed">
                            <p className="text-slate-400">No posts scheduled. Go to "Bulk Upload" to start.</p>
                        </div>
                    )}
                </div>
            </div>
        );
      case 'settings':
         return (
             <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100 max-w-2xl">
                 <h2 className="text-xl font-bold mb-6">Account Settings</h2>
                 <div className="flex items-center justify-between p-4 bg-slate-50 rounded-lg mb-6">
                    <div className="flex items-center">
                        <img src={auth.connectedPage?.picture?.data?.url} className="w-12 h-12 rounded-full border border-slate-200 mr-4" alt="Page" />
                        <div>
                            <h3 className="font-bold text-slate-800">{auth.connectedPage?.name}</h3>
                            <p className="text-sm text-slate-500">Connected Page • ID: {auth.connectedPage?.id}</p>
                        </div>
                    </div>
                    <button 
                        onClick={() => setAuth(prev => ({...prev, connectedPage: null}))}
                        className="text-sm text-primary hover:underline font-medium"
                    >
                        Switch Page
                    </button>
                 </div>
                 <button 
                    onClick={handleLogout}
                    className="w-full border border-red-200 text-red-600 py-2 rounded-lg hover:bg-red-50 transition"
                 >
                     Log Out
                 </button>
             </div>
         )
      default:
        return <div>Unknown Tab</div>;
    }
  };

  return (
    <Layout 
      activeTab={activeTab} 
      onTabChange={setActiveTab} 
      user={auth.user!} 
      connectedPage={auth.connectedPage}
      onLogout={handleLogout}
    >
      {renderContent()}
    </Layout>
  );
};

export default App;