import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cleanInputStyle, Colors } from '../theme/colors';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';

export interface ConnectionUser {
  id: string;
  name: string;
  avatar_url?: string;
  playing_role?: string;
}

interface ConnectionsModalProps {
  visible: boolean;
  onClose: () => void;
  playerName: string;
  initialTab: 'followers' | 'following';
  followers: ConnectionUser[];
  following: ConnectionUser[];
  viewerFollowingIds?: string[];
  onChanged?: () => void;
}

export function ConnectionsModal({
  visible,
  onClose,
  playerName,
  initialTab,
  followers,
  following,
  viewerFollowingIds = [],
  onChanged,
}: ConnectionsModalProps) {
  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'followers' | 'following'>(initialTab);
  const [query, setQuery] = useState('');
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set(viewerFollowingIds));
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      setQuery('');
      setFollowingSet(new Set(viewerFollowingIds));
    }
  }, [visible, initialTab, viewerFollowingIds.join(',')]);

  const activeList = (tab === 'followers' ? followers : following).filter((item) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      (item.playing_role || '').toLowerCase().includes(q)
    );
  });

  const handleToggleFollow = async (targetId: string) => {
    if (!user) {
      onClose();
      router.push('/(auth)/login');
      return;
    }
    const isCurrentlyFollowing = followingSet.has(targetId);
    setBusyId(targetId);
    try {
      await apiRequest(`/api/users/${targetId}/follow`, {
        method: isCurrentlyFollowing ? 'DELETE' : 'POST',
      });
      setFollowingSet((prev) => {
        const next = new Set(prev);
        if (isCurrentlyFollowing) next.delete(targetId);
        else next.add(targetId);
        return next;
      });
      onChanged?.();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not update follow status');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 14, 22) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {playerName}
            </Text>
            <TouchableOpacity hitSlop={10} onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={Colors.cbText} />
            </TouchableOpacity>
          </View>

          {/* Instagram-style Tabs */}
          <View style={styles.tabBar}>
            <TouchableOpacity
              style={[styles.tabItem, tab === 'followers' && styles.tabItemActive]}
              onPress={() => setTab('followers')}
            >
              <Text style={[styles.tabText, tab === 'followers' && styles.tabTextActive]}>
                {followers.length} Followers
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabItem, tab === 'following' && styles.tabItemActive]}
              onPress={() => setTab('following')}
            >
              <Text style={[styles.tabText, tab === 'following' && styles.tabTextActive]}>
                {following.length} Following
              </Text>
            </TouchableOpacity>
          </View>

          {/* Search */}
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={16} color={Colors.cbTextMuted} />
            <TextInput
              style={[styles.searchInput, cleanInputStyle]}
              placeholder={`Search ${tab}...`}
              placeholderTextColor="#94A3B8"
              value={query}
              onChangeText={setQuery}
            />
          </View>

          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            {activeList.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="people-outline" size={34} color="#CBD5E1" />
                <Text style={styles.emptyText}>
                  {query.trim()
                    ? 'No matching players found.'
                    : tab === 'followers'
                    ? 'No followers yet.'
                    : 'Not following any players yet.'}
                </Text>
              </View>
            ) : (
              activeList.map((item) => {
                const isFollowing = followingSet.has(item.id);
                const isMe = user?.id === item.id;
                return (
                  <View key={item.id} style={styles.row}>
                    <TouchableOpacity
                      style={styles.rowLeft}
                      activeOpacity={0.8}
                      onPress={() => {
                        onClose();
                        router.push(`/player/${encodeURIComponent(`user:${item.id}`)}`);
                      }}
                    >
                      {item.avatar_url ? (
                        <Image source={{ uri: item.avatar_url }} style={styles.avatarImg} />
                      ) : (
                        <View style={styles.avatarFallback}>
                          <Text style={styles.avatarInitials}>
                            {item.name.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.playerName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.playerRole} numberOfLines={1}>
                          {item.playing_role || 'Cricketer'}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    {!isMe && (
                      <TouchableOpacity
                        style={[styles.followBtn, isFollowing && styles.followingBtn]}
                        disabled={busyId === item.id}
                        onPress={() => handleToggleFollow(item.id)}
                      >
                        <Text style={[styles.followText, isFollowing && styles.followingText]}>
                          {isFollowing ? 'Following' : 'Follow'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxWidth: 580,
    width: '100%',
    alignSelf: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: { fontSize: 17, fontWeight: '800', color: Colors.cbText, flex: 1, marginRight: 8 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.cbSurface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.cbBorder,
    marginBottom: 10,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabItemActive: { borderBottomColor: Colors.cbHero },
  tabText: { fontSize: 13.5, fontWeight: '700', color: Colors.cbTextMuted },
  tabTextActive: { color: Colors.cbHero, fontWeight: '800' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.cbSurface,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: Colors.cbText, paddingVertical: 0 },
  emptyWrap: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyText: { fontSize: 13, color: Colors.cbTextMuted, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 10,
  },
  rowLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  avatarImg: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.cbHero,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitials: { color: Colors.cbMint, fontWeight: '900', fontSize: 14 },
  playerName: { fontSize: 14.5, fontWeight: '700', color: Colors.cbText },
  playerRole: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 1 },
  followBtn: {
    backgroundColor: Colors.cbHero,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 10,
  },
  followingBtn: {
    backgroundColor: Colors.cbSurface,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
  },
  followText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  followingText: { color: Colors.cbText },
});
