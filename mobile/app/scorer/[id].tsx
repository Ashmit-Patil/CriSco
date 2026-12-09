import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { apiRequest, WS_BASE_URL } from '../../src/services/api';
import { ScorerConsole } from '../../src/components/ScorerConsole';
import { Colors } from '../../src/theme/colors';

export default function ScorerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<any>(null);

  const load = async () => {
    try {
      const res = await apiRequest(`/api/matches/${id}`);
      setData(res);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Unable to load match');
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [id])
  );

  useEffect(() => {
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(WS_BASE_URL);
      ws.onopen = () => ws?.send(JSON.stringify({ type: 'subscribe', matchId: id }));
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'match_update' && msg.matchId === id && msg.data) {
            setData(msg.data);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
    return () => ws?.close();
  }, [id]);

  if (!data) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.scorerBg }}>
        <ActivityIndicator size="large" color={Colors.cbGreen} />
      </View>
    );
  }

  return (
    <ScorerConsole
      matchData={data}
      onStartToss={async (tossWinnerId, tossDecision) => {
        const res = await apiRequest(`/api/matches/${id}/toss`, {
          method: 'POST',
          body: { tossWinnerId, tossDecision },
        });
        setData(res);
      }}
      onScoreBall={async (payload) => {
        const res = await apiRequest(`/api/matches/${id}/balls`, {
          method: 'POST',
          body: payload,
        });
        setData(res);
      }}
      onUndoBall={async () => {
        try {
          const res = await apiRequest(`/api/matches/${id}/balls/last`, { method: 'DELETE' });
          setData(res);
        } catch (err: any) {
          Alert.alert('Undo', err.message || 'Nothing to undo');
        }
      }}
      onEditBall={async (ballId, payload) => {
        const res = await apiRequest(`/api/matches/${id}/balls/${ballId}`, {
          method: 'PATCH',
          body: payload,
        });
        setData(res);
      }}
      onSetCrease={async (payload) => {
        const res = await apiRequest(`/api/matches/${id}/crease`, {
          method: 'POST',
          body: payload,
        });
        setData(res);
      }}
      onBowlerRetiredHurt={async (replacementBowlerKey) => {
        const res = await apiRequest(`/api/matches/${id}/bowler-retired-hurt`, {
          method: 'POST',
          body: { replacementBowlerKey },
        });
        setData(res);
      }}
      onSwapBatter={async (oldPlayerKey, newPlayerKey) => {
        const res = await apiRequest(`/api/matches/${id}/swap-batter`, {
          method: 'POST',
          body: { oldPlayerKey, newPlayerKey },
        });
        setData(res);
      }}
      onEndInnings={async () => {
        const res = await apiRequest(`/api/matches/${id}/end-innings`, { method: 'POST' });
        setData(res);
      }}
      onActivateImpact={async (teamId, playerKey) => {
        const res = await apiRequest(`/api/matches/${id}/squad`, {
          method: 'POST',
          body: { teamId, playerKey, squadRole: 'impact', enteredAsImpact: true },
        });
        setData(res);
      }}
      onSaveSquadMember={async (payload) => {
        const res = await apiRequest(`/api/matches/${id}/squad`, {
          method: 'POST',
          body: payload,
        });
        setData(res);
      }}
      onRemoveSquadMember={async (teamId, playerKey) => {
        const res = await apiRequest(
          `/api/matches/${id}/squad/${encodeURIComponent(playerKey)}?teamId=${encodeURIComponent(teamId)}`,
          { method: 'DELETE' }
        );
        setData(res);
      }}
      onFollowOnDecision={async (enforce) => {
        const res = await apiRequest(`/api/matches/${id}/follow-on`, {
          method: 'POST',
          body: { enforce },
        });
        setData(res);
      }}
      onResolveTie={async (decision) => {
        const res = await apiRequest(`/api/matches/${id}/resolve-tie`, {
          method: 'POST',
          body: { decision },
        });
        setData(res);
      }}
      onFinishResult={async (outcome) => {
        const res = await apiRequest(`/api/matches/${id}/finish-result`, {
          method: 'POST',
          body: { outcome },
        });
        setData(res);
      }}
      onOpenMatchCenter={() => router.push(`/match/${id}`)}
      onTransferScorer={async (email) => {
        try {
          const res = await apiRequest(`/api/matches/${id}/transfer-scorer`, {
            method: 'POST',
            body: { email },
          });
          setData(res);
          Alert.alert('Transferred', 'Scorer power has been transferred.');
        } catch (err: any) {
          Alert.alert('Transfer Failed', err.message);
        }
      }}
    />
  );
}
