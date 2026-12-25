import React from 'react';
import { TouchableOpacity, View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface AiPhotoAnalyzeBarProps {
  isDark: boolean;
  loading: boolean;
  label: string;
  subtitle?: string;
  onPress: () => void;
}

export const AiPhotoAnalyzeBar: React.FC<AiPhotoAnalyzeBarProps> = ({
  isDark,
  loading,
  label,
  subtitle,
  onPress,
}) => {
  return (
    <TouchableOpacity
      style={[
        styles.bar,
        !isDark && {
          backgroundColor: '#F0F9FF',
          borderColor: '#7DD3FC',
        },
        loading && { opacity: 0.72 },
      ]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.8}
    >
      <View style={[styles.iconWrap, !isDark && { backgroundColor: '#E0F2FE' }]}>
        {loading ? (
          <ActivityIndicator size="small" color={isDark ? '#38BDF8' : '#0284C7'} />
        ) : (
          <Ionicons name="scan-outline" size={17} color={isDark ? '#38BDF8' : '#0284C7'} />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, !isDark && { color: '#0369A1' }]}>
          {loading ? 'AI đang phân tích ảnh hiện trường...' : label}
        </Text>
        {subtitle ? (
          <Text style={[styles.sub, !isDark && { color: '#0284C7' }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {!loading ? (
        <View style={[styles.badge, !isDark && { backgroundColor: '#0284C7' }]}>
          <Text style={styles.badgeText}>AI</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.42)',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginTop: 8,
    gap: 9,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#7DD3FC',
  },
  sub: {
    fontSize: 10.5,
    color: '#94A3B8',
    marginTop: 1,
    fontWeight: '600',
  },
  badge: {
    backgroundColor: '#38BDF8',
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.4,
  },
});

