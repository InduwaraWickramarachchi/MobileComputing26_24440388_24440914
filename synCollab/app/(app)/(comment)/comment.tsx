
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { theme } from '../../../src/constants/theme';
import { Comment } from '../../../src/types/types';
import {
  createComment,
  getCommentsByTaskId,
} from '../../../src/db/comments';

export default function CommentScreen() {
  const params = useLocalSearchParams();
  const taskId = Array.isArray(params.taskId)
    ? params.taskId[0]
    : params.taskId;

  const [comment, setComment] = useState('');
  const [comments, setComments] = useState<Comment[]>([]);
  const [sending, setSending] = useState(false);

  // Load comments when the screen opens
  useEffect(() => {
    if (!taskId) return;

    getCommentsByTaskId(taskId)
      .then(setComments)
      .catch(error => {
        console.error('Error loading comments:', error);
        Alert.alert('Error', 'Could not load comments.');
      });
  }, [taskId]);

  // Save a new comment
  const handleSend = async () => {
    const content = comment.trim();

    if (!content || !taskId || sending) return;

    const now = new Date().toISOString();

    const newComment: Comment = {
      id: `${Date.now()}-${Math.random()}`,
      task_id: taskId,
      creator_id: null,
      content,
      created_at: now,
      client_updated_at: now,
      updated_at: null,
      deleted: false,
    };

    try {
      setSending(true);

      await createComment(newComment);

      setComments(previous => [...previous, newComment]);
      setComment('');
    } catch (error) {
      console.error('Error creating comment:', error);
      Alert.alert('Error', 'Could not send your comment.');
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.content}>
        <Text style={styles.heading}>Comments</Text>

        <FlatList
          data={comments}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No comments yet.</Text>
              <Text style={styles.subtitle}>
                Be the first to share your thoughts!
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.commentItem}>
              <Text style={styles.commentText}>{item.content}</Text>
              <Text style={styles.commentDate}>
                {new Date(item.created_at).toLocaleString()}
              </Text>
            </View>
          )}
        />

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder="Write a comment..."
            placeholderTextColor={theme.colors.textLight}
            value={comment}
            onChangeText={setComment}
            multiline
          />

          <Pressable
            style={[
              styles.sendButton,
              (!comment.trim() || sending) && styles.disabledButton,
            ]}
            onPress={handleSend}
            disabled={!comment.trim() || sending}
          >
            <Text style={styles.sendText}>
              {sending ? 'Sending...' : 'Send'}
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.backgrounds.lightGray,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  heading: {
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 20,
  },
  listContent: {
    flexGrow: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  subtitle: {
    marginTop: 8,
    color: theme.colors.textLight,
  },
  commentItem: {
    backgroundColor: theme.backgrounds.white,
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
  },
  commentText: {
    fontSize: 15,
    color: theme.colors.text,
  },
  commentDate: {
    fontSize: 11,
    color: theme.colors.textLight,
    marginTop: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.backgrounds.white,
    borderRadius: 12,
    padding: 8,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    maxHeight: 100,
    padding: 10,
    color: theme.colors.text,
  },
  sendButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  disabledButton: {
    opacity: 0.5,
  },
  sendText: {
    color: theme.colors.textWhite,
    fontWeight: '600',
  },
});
