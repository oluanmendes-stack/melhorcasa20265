import { supabase, isSupabaseConfigured } from './supabase';
import { Property, PropertySnapshot } from '@/types/property';

export type Invite = { fromId: string; fromUsername: string };

export type Match = { property: PropertySnapshot; withUserId?: string };

export type User = {
  id: string;
  username: string;
  password?: string;
  likedProperties: PropertySnapshot[];
  dislikedProperties: PropertySnapshot[];
  invites: Invite[];
  roommates: string[];
  matches: Match[];
};

let currentUserId: string | null = null;

const LOCAL_USERS_KEY = 'app_users_v2';

// Helper for local storage users
function getLocalUsers(): User[] {
  try {
    const stored = localStorage.getItem(LOCAL_USERS_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch (e) {
    console.error('Error reading local users', e);
    return [];
  }
}

function saveLocalUsers(users: User[]) {
  try {
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  } catch (e) {
    console.error('Error saving local users', e);
  }
}

// Initialize current user from session storage
export async function initializeAuth() {
  try {
    const stored = sessionStorage.getItem('app_current_user_id_v2');
    if (stored) {
      currentUserId = stored;
    }
  } catch (e) {
    console.error('initializeAuth error', e);
  }
}

export function setCurrentUserId(id: string | null) {
  if (id) {
    sessionStorage.setItem('app_current_user_id_v2', id);
    currentUserId = id;
  } else {
    sessionStorage.removeItem('app_current_user_id_v2');
    currentUserId = null;
  }
}

export async function getAllUsers(): Promise<User[]> {
  if (!isSupabaseConfigured) {
    return getLocalUsers();
  }

  try {
    const { data: users, error } = await supabase
      .from('users')
      .select('id, username');

    if (error) throw error;

    const result: User[] = [];
    for (const user of users || []) {
      const fullUser = await getUserById(user.id);
      if (fullUser) result.push(fullUser);
    }

    return result;
  } catch (e) {
    console.error('getAllUsers error', e);
    return getLocalUsers(); // Fallback to local on network error
  }
}

export async function getUserById(id: string): Promise<User | undefined> {
  if (!isSupabaseConfigured) {
    return getLocalUsers().find(u => u.id === id);
  }

  try {
    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('id, username')
      .eq('id', id)
      .single();

    if (userError || !userData) {
      if (userError) console.error('getUserById error', userError);
      return getLocalUsers().find(u => u.id === id); // Fallback to local
    }

    // Get liked properties
    const { data: liked } = await supabase
      .from('liked_properties')
      .select('property_data')
      .eq('user_id', id);

    // Get disliked properties
    const { data: disliked } = await supabase
      .from('disliked_properties')
      .select('property_data')
      .eq('user_id', id);

    // Get invites
    const { data: invites } = await supabase
      .from('invites')
      .select('from_user_id, from_username')
      .eq('to_user_id', id);

    // Get roommates
    const { data: roommatePairs } = await supabase
      .from('roommates')
      .select('user_a_id, user_b_id')
      .or(`user_a_id.eq.${id},user_b_id.eq.${id}`);

    // Get matches
    const { data: matches } = await supabase
      .from('matches')
      .select('user_a_id, user_b_id, property_data')
      .or(`user_a_id.eq.${id},user_b_id.eq.${id}`);

    const roommates = roommatePairs?.flatMap(pair => {
      if (pair.user_a_id === id) return [pair.user_b_id];
      return [pair.user_a_id];
    }) || [];

    const matchList = matches?.map(m => ({
      property: m.property_data as PropertySnapshot,
      withUserId: m.user_a_id === id ? m.user_b_id : m.user_a_id
    })) || [];

    return {
      id: userData.id,
      username: userData.username,
      likedProperties: liked?.map(item => item.property_data as PropertySnapshot) || [],
      dislikedProperties: disliked?.map(item => item.property_data as PropertySnapshot) || [],
      invites: invites?.map(i => ({ fromId: i.from_user_id, fromUsername: i.from_username })) || [],
      roommates,
      matches: matchList
    };
  } catch (e) {
    console.error('getUserById error', e);
    return getLocalUsers().find(u => u.id === id); // Fallback to local
  }
}

export async function getCurrentUser(): Promise<User | null> {
  if (!currentUserId) return null;
  return await getUserById(currentUserId) || null;
}

export async function registerUser(
  username: string,
  password: string
): Promise<{ success: boolean; message?: string; user?: User }> {
  try {
    if (isSupabaseConfigured) {
      // Check if user already exists in Supabase
      const { data: existing } = await supabase
        .from('users')
        .select('id')
        .ilike('username', username)
        .single();

      if (existing) {
        return { success: false, message: 'Usuário já existe' };
      }

      // Create new user in Supabase
      const userId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const { error: insertError } = await supabase
        .from('users')
        .insert([{ id: userId, username, password }]);

      if (insertError) {
        throw insertError;
      }

      const user = await getUserById(userId);
      setCurrentUserId(userId);
      return { success: true, user: user || undefined };
    }
  } catch (e: any) {
    console.error('registerUser Supabase error', e);
    // Fallback to local storage
  }

  // Local storage registration
  const users = getLocalUsers();
  if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
    return { success: false, message: 'Usuário já existe' };
  }

  const userId = `user-local-${Date.now()}`;
  const newUser: User = {
    id: userId,
    username,
    password,
    likedProperties: [],
    dislikedProperties: [],
    invites: [],
    roommates: [],
    matches: []
  };

  users.push(newUser);
  saveLocalUsers(users);
  setCurrentUserId(userId);

  return { success: true, user: newUser };
}

export async function loginUser(
  username: string,
  password: string
): Promise<{ success: boolean; message?: string; user?: User }> {
  try {
    if (isSupabaseConfigured) {
      const { data: users, error } = await supabase
        .from('users')
        .select('id, password')
        .ilike('username', username);

      if (!error && users && users.length > 0) {
        const user = users[0];
        if (user.password === password) {
          const fullUser = await getUserById(user.id);
          setCurrentUserId(user.id);
          return { success: true, user: fullUser || undefined };
        } else {
          return { success: false, message: 'Senha inválida' };
        }
      }
    }
  } catch (e: any) {
    console.error('loginUser Supabase error', e);
  }

  // Local storage login fallback
  const users = getLocalUsers();
  const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());

  if (!user) {
    return { success: false, message: 'Usuário não encontrado' };
  }

  if (user.password !== password) {
    return { success: false, message: 'Senha inválida' };
  }

  setCurrentUserId(user.id);
  return { success: true, user };
}

export function logoutUser() {
  setCurrentUserId(null);
}

export async function addInvite(
  toUserId: string,
  fromUserId: string
): Promise<{ success: boolean; message?: string }> {
  const fromUser = await getUserById(fromUserId);
  if (!fromUser) return { success: false, message: 'Usuário inválido' };

  try {
    if (isSupabaseConfigured) {
      const { data: existing } = await supabase
        .from('invites')
        .select('id')
        .eq('to_user_id', toUserId)
        .eq('from_user_id', fromUserId)
        .single();

      if (existing) return { success: false, message: 'Convite já enviado' };

      const inviteId = `invite-${Date.now()}`;
      await supabase.from('invites').insert([{
        id: inviteId,
        to_user_id: toUserId,
        from_user_id: fromUserId,
        from_username: fromUser.username
      }]);

      return { success: true };
    }
  } catch (e) {
    console.error('addInvite Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const toUser = users.find(u => u.id === toUserId);
  if (!toUser) return { success: false, message: 'Usuário destino não encontrado' };

  if (toUser.invites.some(i => i.fromId === fromUserId)) {
    return { success: false, message: 'Convite já enviado' };
  }

  toUser.invites.push({ fromId: fromUserId, fromUsername: fromUser.username });
  saveLocalUsers(users);
  return { success: true };
}

export async function acceptInvite(
  userId: string,
  fromUserId: string
): Promise<{ success: boolean; message?: string }> {
  try {
    if (isSupabaseConfigured) {
      await supabase.from('invites').delete().eq('to_user_id', userId).eq('from_user_id', fromUserId);
      await supabase.from('roommates').insert([{
        id: `rm-${Date.now()}`,
        user_a_id: userId,
        user_b_id: fromUserId
      }]);
      return { success: true };
    }
  } catch (e) {
    console.error('acceptInvite Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const user = users.find(u => u.id === userId);
  const fromUser = users.find(u => u.id === fromUserId);

  if (user && fromUser) {
    user.invites = user.invites.filter(i => i.fromId !== fromUserId);
    if (!user.roommates.includes(fromUserId)) user.roommates.push(fromUserId);
    if (!fromUser.roommates.includes(userId)) fromUser.roommates.push(userId);
    saveLocalUsers(users);
    return { success: true };
  }

  return { success: false, message: 'Erro ao aceitar convite' };
}

export async function addLikeForUser(
  userId: string,
  property: PropertySnapshot
): Promise<string[]> {
  try {
    if (isSupabaseConfigured) {
      const user = await getUserById(userId);
      if (user && !user.likedProperties.some(p => propertiesEqual(p, property))) {
        await supabase.from('liked_properties').insert([{
          id: `like-${Date.now()}`,
          user_id: userId,
          property_data: property
        }]);
        
        await supabase.from('disliked_properties').delete()
          .eq('user_id', userId).filter('property_data->id', 'eq', property.id);

        const createdMatches: string[] = [];
        for (const rmId of user.roommates) {
          const other = await getUserById(rmId);
          if (other?.likedProperties.some(p => propertiesEqual(p, property))) {
            await addMatchBetweenUsers(userId, rmId, property);
            createdMatches.push(rmId);
          }
        }
        return createdMatches;
      }
    }
  } catch (e) {
    console.error('addLikeForUser Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const user = users.find(u => u.id === userId);
  if (!user) return [];

  if (!user.likedProperties.some(p => propertiesEqual(p, property))) {
    user.likedProperties.push(property);
    user.dislikedProperties = user.dislikedProperties.filter(p => !propertiesEqual(p, property));
    
    const createdMatches: string[] = [];
    for (const rmId of user.roommates) {
      const other = users.find(u => u.id === rmId);
      if (other?.likedProperties.some(p => propertiesEqual(p, property))) {
        if (!user.matches.some(m => propertiesEqual(m.property, property) && m.withUserId === rmId)) {
          user.matches.push({ property, withUserId: rmId });
        }
        if (!other.matches.some(m => propertiesEqual(m.property, property) && m.withUserId === userId)) {
          other.matches.push({ property, withUserId: userId });
        }
        createdMatches.push(rmId);
      }
    }
    saveLocalUsers(users);
    return createdMatches;
  }
  return [];
}

export async function addDislikeForUser(
  userId: string,
  property: PropertySnapshot
): Promise<void> {
  try {
    if (isSupabaseConfigured) {
      const user = await getUserById(userId);
      if (user && !user.dislikedProperties.some(p => propertiesEqual(p, property))) {
        await supabase.from('disliked_properties').insert([{
          id: `dislike-${Date.now()}`,
          user_id: userId,
          property_data: property
        }]);
        await supabase.from('liked_properties').delete()
          .eq('user_id', userId).filter('property_data->id', 'eq', property.id);
      }
      return;
    }
  } catch (e) {
    console.error('addDislikeForUser Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const user = users.find(u => u.id === userId);
  if (user && !user.dislikedProperties.some(p => propertiesEqual(p, property))) {
    user.dislikedProperties.push(property);
    user.likedProperties = user.likedProperties.filter(p => !propertiesEqual(p, property));
    saveLocalUsers(users);
  }
}

export async function addMatchBetweenUsers(
  userAId: string,
  userBId: string,
  property: PropertySnapshot
): Promise<void> {
  try {
    if (isSupabaseConfigured) {
      await supabase.from('matches').insert([
        { id: `m-${Date.now()}-1`, user_a_id: userAId, user_b_id: userBId, property_data: property },
        { id: `m-${Date.now()}-2`, user_a_id: userBId, user_b_id: userAId, property_data: property }
      ]);
      return;
    }
  } catch (e) {
    console.error('addMatchBetweenUsers Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const a = users.find(u => u.id === userAId);
  const b = users.find(u => u.id === userBId);
  if (a && b) {
    if (!a.matches.some(m => propertiesEqual(m.property, property) && m.withUserId === userBId)) {
      a.matches.push({ property, withUserId: userBId });
    }
    if (!b.matches.some(m => propertiesEqual(m.property, property) && m.withUserId === userAId)) {
      b.matches.push({ property, withUserId: userAId });
    }
    saveLocalUsers(users);
  }
}

export async function getUserLikes(userId: string): Promise<PropertySnapshot[]> {
  const u = await getUserById(userId);
  return u ? u.likedProperties : [];
}

export async function getUserDislikes(userId: string): Promise<PropertySnapshot[]> {
  const u = await getUserById(userId);
  return u ? u.dislikedProperties : [];
}

export async function getUserMatches(userId: string): Promise<Match[]> {
  const u = await getUserById(userId);
  return u ? u.matches : [];
}

export async function removeLikeForUser(
  userId: string,
  property: PropertySnapshot
): Promise<void> {
  try {
    if (isSupabaseConfigured) {
      // First, get all liked properties to find the matching one
      const { data: likedProps, error: fetchError } = await supabase
        .from('liked_properties')
        .select('id')
        .eq('user_id', userId);

      if (fetchError) throw fetchError;

      // Find the ID of the property that matches
      if (likedProps && likedProps.length > 0) {
        // Delete by finding and comparing properties
        const { data: allLiked } = await supabase
          .from('liked_properties')
          .select('*')
          .eq('user_id', userId);

        if (allLiked) {
          for (const item of allLiked) {
            const propData = item.property_data as PropertySnapshot;
            if (propertiesEqual(propData, property)) {
              await supabase.from('liked_properties').delete().eq('id', item.id);
              break;
            }
          }
        }
      }
      return;
    }
  } catch (e) {
    console.error('removeLikeForUser Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const user = users.find(u => u.id === userId);
  if (user) {
    user.likedProperties = user.likedProperties.filter(p => !propertiesEqual(p, property));
    saveLocalUsers(users);
  }
}

export async function removeDislikeForUser(
  userId: string,
  property: PropertySnapshot
): Promise<void> {
  try {
    if (isSupabaseConfigured) {
      // First, get all disliked properties to find the matching one
      const { data: allDisliked } = await supabase
        .from('disliked_properties')
        .select('*')
        .eq('user_id', userId);

      if (allDisliked) {
        for (const item of allDisliked) {
          const propData = item.property_data as PropertySnapshot;
          if (propertiesEqual(propData, property)) {
            await supabase.from('disliked_properties').delete().eq('id', item.id);
            break;
          }
        }
      }
      return;
    }
  } catch (e) {
    console.error('removeDislikeForUser Supabase error', e);
  }

  // Local fallback
  const users = getLocalUsers();
  const user = users.find(u => u.id === userId);
  if (user) {
    user.dislikedProperties = user.dislikedProperties.filter(p => !propertiesEqual(p, property));
    saveLocalUsers(users);
  }
}

function normalize(s?: string) {
  if (!s) return '';
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

function propertiesEqual(a: Property, b: Property) {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  if (a.link && b.link && normalize(a.link) === normalize(b.link)) return true;
  const na = normalize(a.nome || '');
  const nb = normalize(b.nome || '');
  const la = normalize(a.localizacao || '');
  const lb = normalize(b.localizacao || '');
  const va = normalize(a.valor || '');
  const vb = normalize(b.valor || '');
  if (na && nb && la && lb) {
    if (na === nb && la === lb) return true;
  }
  if (na && nb && va && vb && na === nb && va === vb) return true;
  return false;
}
