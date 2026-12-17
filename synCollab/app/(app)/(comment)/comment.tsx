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
  Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { theme } from '../../../src/constants/theme';
import { Comment } from '../../../src/types/types';
import {
  createComment,
  getCommentsWithAuthorsByTaskId,
  updateComment,
  deleteComment,
  saveUserLocally,
  CommentWithAuthor,
} from '../../../src/db/comments';
import { useAuthentication } from '../../../src/auth/AuthProvider';
import { syncAfterLocalWrite } from '../../../src/sync/syncEngine';
import { useAppSelector } from '../../../src/store';
import { useHeaderHeight } from 'expo-router/react-navigation';

export default function CommentScreen() {
  const headerHeight = useHeaderHeight();
  const params = useLocalSearchParams();
  const taskId = Array.isArray(params.taskId) ? params.taskId[0] : params.taskId;

  const { session } = useAuthentication();

  const [comment, setComment] = useState('');
  const [comments, setComments] = useState<CommentWithAuthor[]>([]);
  const [sending, setSending] = useState(false);
  const [editingComment, setEditingComment] = useState<CommentWithAuthor | null>(null);

  const myId = session?.user.id;
  const dataVersion = useAppSelector(s => s.sync.dataVersion);

  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const loadComments = useCallback(async () => {
    if (!taskId) return;
    setComments(await getCommentsWithAuthorsByTaskId(taskId));
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;
    let active = true;
    getCommentsWithAuthorsByTaskId(taskId)
      .then(result => {
        if (active) setComments(result);
      })
      .catch(error => {
        console.error('Error loading comments:', error);
        Alert.alert('Error', 'Could not load comments.');
      });
    return () => {
      active = false;
    };
  }, [taskId, dataVersion]);

  const handleEdit = (item: CommentWithAuthor) => {
    setEditingComment(item);
    setComment(item.content);
  };

  const handleCancelEdit = () => {
    setEditingComment(null);
    setComment('');
  };

  const handleSend = async () => {
    const content = comment.trim();

    if (!content || !taskId || sending) return;

    try {
      setSending(true);

      if (editingComment) {
        const updatedComment: Comment = {
          ...editingComment,
          content,
          client_updated_at: new Date().toISOString(),
          updated_at: null,
        };

        await updateComment(updatedComment);
        syncAfterLocalWrite();

        setEditingComment(null);
        setComment('');

        await loadComments();
      } else {
        if (!session?.user) {
          Alert.alert('Authentication required', 'Please sign in before adding a comment.');
          return;
        }

        const user = session.user;

        const userName =
          typeof user.user_metadata?.name === 'string' ? user.user_metadata.name : null;

        await saveUserLocally({
          id: user.id,
          name: userName,
          email: user.email ?? null,
        });

        const now = new Date().toISOString();

        const newComment: Comment = {
          id: Crypto.randomUUID(),
          task_id: taskId,
          creator_id: user.id,
          content,
          created_at: now,
          client_updated_at: now,
          updated_at: null,
          deleted: false,
        };

        await createComment(newComment);
        syncAfterLocalWrite();

        setComment('');
        await loadComments();
      }
    } catch (error) {
      console.error('Error saving comment:', error);

      Alert.alert(
        'Error',
        editingComment ? 'Could not update your comment.' : 'Could not send your comment.',
      );
    } finally {
      setSending(false);
    }
  };

  const handleDelete = (item: CommentWithAuthor) => {
    Alert.alert('Delete Comment', 'Are you sure you want to delete this comment?', [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComment(item);
            syncAfterLocalWrite();

            if (editingComment?.id === item.id) {
              setEditingComment(null);
              setComment('');
            }

            await loadComments();
          } catch (error) {
            console.error('Error deleting comment:', error);
            Alert.alert('Error', 'Could not delete the comment.');
          }
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior="padding"
      enabled={Platform.OS === 'android'}
      keyboardVerticalOffset={headerHeight}
    >
      <View style={[styles.content, { paddingBottom: keyboardOpen ? 8 : insets.bottom + 8 }]}>
        <FlatList
          data={comments}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No comments yet.</Text>
              <Text style={styles.subtitle}>Be the first to share your thoughts!</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.commentItem}>
              <Text style={styles.authorName}>{item.author_name}</Text>

              <Text style={styles.commentText}>{item.content}</Text>

              <Text style={styles.commentDate}>{new Date(item.created_at).toLocaleString()}</Text>

              {item.creator_id === myId && (
                <View style={styles.actionButtons}>
                  <Pressable style={styles.editButton} onPress={() => handleEdit(item)}>
                    <Text style={styles.editText}>Edit</Text>
                  </Pressable>

                  <Pressable style={styles.deleteButton} onPress={() => handleDelete(item)}>
                    <Text style={styles.deleteText}>Delete</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}
        />

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder={editingComment ? 'Edit your comment...' : 'Write a comment...'}
            placeholderTextColor={theme.colors.textLight}
            value={comment}
            onChangeText={setComment}
            multiline
          />

          <Pressable
            style={[styles.sendButton, (!comment.trim() || sending) && styles.disabledButton]}
            onPress={handleSend}
            disabled={!comment.trim() || sending}
          >
            <Text style={styles.sendText}>
              {sending ? 'Saving...' : editingComment ? 'Save Changes' : 'Send'}
            </Text>
          </Pressable>
        </View>

        {editingComment && (
          <Pressable style={styles.cancelButton} onPress={handleCancelEdit} disabled={sending}>
            <Text style={styles.cancelText}>Cancel Edit</Text>
          </Pressable>
        )}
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
  authorName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.primary,
    marginBottom: 8,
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
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
  },
  editButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: theme.colors.primary,
  },
  editText: {
    color: theme.colors.textWhite,
    fontWeight: '600',
  },
  deleteButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#DC2626',
  },
  deleteText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.backgrounds.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.gray,
    padding: 8,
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
  cancelButton: {
    alignSelf: 'flex-end',
    padding: 8,
  },
  cancelText: {
    color: theme.colors.textLight,
    fontWeight: '600',
  },
});
