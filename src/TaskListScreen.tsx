import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, Alert, FlatList, Keyboard, Modal, ScrollView,
  SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useSelector} from 'react-redux';
import Icon from 'react-native-vector-icons/MaterialIcons';
import moment from 'moment';
import {showMessage} from 'react-native-flash-message';
import AddTaskForm from './AddTaskForm';
import {axiosRequest} from './utils/ApiRequest';
import Constant from './utils/Constant';
import Url from './utils/Url';
import {RootState} from './redux/store';

// Keep this file beside the original component so these relative imports resolve.
// Field casing matches the dynamic SQL response.
type Task = {
  taskId?: number | string; taskTitle?: string; taskDescription?: string | null;
  categoryName?: string | null; responsiblePerson?: string | null;
  startDatetime?: string | null; finishDatetime?: string | null;
  StatusType?: string | null; TaskStageName?: string | null;
  TaskStatus?: string | null; Taskpriority?: string | null;
  taskStageId?: number; taskProgressPerc?: number | string | null;
  actualPoint?: number | string | null; gainPoint?: number | string | null;
  losePoint?: number | string | null;
};
const plainText = (value?: string | null) => String(value ?? '')
  .replace(/<br\s*\/?\s*>/gi, '\n')
  .replace(/<\/(p|div|li)>/gi, '\n')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .trim();
const taskStatus = (task: Task) => task.StatusType?.trim() || task.TaskStageName?.trim() || 'Unspecified';
const statusColors = (status: string) => {
  const value = status.toLowerCase();
  if (value.includes('completed')) return {color: '#21805A', backgroundColor: '#EAF8F1'};
  if (value.includes('closed')) return {color: '#667085', backgroundColor: '#EEF1F5'};
  if (value.includes('overdue') || value.includes('delete')) return {color: '#BB4545', backgroundColor: '#FFF0EE'};
  if (value.includes('upcomming') || value.includes('upcoming')) return {color: '#8461B0', backgroundColor: '#F3EDFC'};
  if (value.includes('today') || value === 'active') return {color: '#2858DF', backgroundColor: '#EFF3FF'};
  return {color: '#64748B', backgroundColor: '#F0F3F7'};
};
const displayDate = (value?: string | null) => {
  if (!value) return '—';
  const date = moment(value.trim(), [moment.ISO_8601, 'MMM D YYYY h:mmA', 'MMM D YYYY h:mm A', 'MMM D YYYY hh:mmA', 'YYYY-MM-DD HH:mm:ss'], 'en', true);
  return date.isValid() ? date.format('DD MMM YYYY · hh:mm A') : value;
};
const progressValue = (value: Task['taskProgressPerc']) => {
  if (value == null || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : null;
};
type TaskValues = {
  title?: string; description?: string; p_name?: number | string;
  category?: number | string; assignedTo?: number | string; dueDate?: string | Date;
};
const BLUE = '#2858DF';
const TASK_LIST_API = 'https://studentapinew.university99.com/api/tms/T01SearchTaskMasterDetails';
const errorMessage = (error: any, fallback: string) =>
  error?.response?.data?.message || error?.message || fallback;

const TaskListScreen = () => {
  const user = useSelector((state: RootState) => state?.user);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [showAddTask, setShowAddTask] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  // Existing login maps the responsible employee identifier to linkId.
  const responsiblePersonId = Number(user?.userInfo?.linkId);
  const mounted = useRef(true);
  const requestNumber = useRef(0);
  const savingRef = useRef(false);
  

  useEffect(() => {
    mounted.current = true;
    return () => {mounted.current = false; requestNumber.current += 1;};
  }, []);

  const fetchTasks = useCallback(async (refresh = false) => {
    const request = ++requestNumber.current;
    setLoadError('');
    setLoading(!refresh);
    setRefreshing(refresh);
    try {
      if (!Number.isSafeInteger(responsiblePersonId) || responsiblePersonId <= 0) {
        setTasks([]);
        throw new Error('Your employee linkId is missing. Please log in again.');
      }
      // Put the query in the URL so it works with the existing GET helper.
      const url = `${TASK_LIST_API}?ResponsiblePersonId=${encodeURIComponent(String(responsiblePersonId))}`;
      const {data} = await axiosRequest(url, Constant.API_REQUEST_METHOD.GET);
      const rows = Array.isArray(data) ? data : data?.data;
      console.log(rows);
      
      if (data?.isSuccess === false || !Array.isArray(rows)) {
        throw new Error(data?.message || 'The task API returned an unexpected response.');
      }
      if (mounted.current && request === requestNumber.current) {
        setTasks(rows);
      }
    } catch (error) {
      if (mounted.current && request === requestNumber.current) {
        setLoadError(errorMessage(error, 'Unable to load tasks. Please try again.'));
      }
    } finally {
      if (mounted.current && request === requestNumber.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [responsiblePersonId]);

  useFocusEffect(useCallback(() => {
    setTasks([]);
    setStatusFilter(null);
    void fetchTasks();
    return () => {requestNumber.current += 1;};
  }, [fetchTasks]));

  const statusOptions = useMemo(() => Array.from(new Set(tasks.map(taskStatus))), [tasks]);
  const visibleTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks.filter(task => {
      const matchesStatus = statusFilter === null || taskStatus(task) === statusFilter;
      const matchesSearch = !query || [task.taskTitle, plainText(task.taskDescription),
        task.categoryName, task.responsiblePerson, task.StatusType, task.TaskStageName,
        task.TaskStatus, task.Taskpriority, task.taskId]
        .some(value => String(value ?? '').toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [tasks, search, statusFilter]);

  const closeAddTask = () => {
    if (!savingRef.current) setShowAddTask(false);
  };

  const addTask = async (values: TaskValues) => {
    if (savingRef.current) return;
    const title = values?.title?.trim();
    if (!title) {
      Alert.alert('Task title required', 'Please enter a task title.');
      return;
    }
    if (!user?.userInfo?.AgentId) {
      Alert.alert('Unable to create task', 'Your employee profile is missing. Please log in again.');
      return;
    }
    const dueDate = values.dueDate ? moment(values.dueDate) : moment();
    if (!dueDate.isValid()) {
      Alert.alert('Invalid due date', 'Please select a valid due date.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    Keyboard.dismiss();
    try {
      // Preserve the existing ADD_TASK contract and business defaults.
      const payload = {
        taskTitle: title,
        taskDescription: values.description,
        projectId: values.p_name,
        taskCategoryId: values.category,
        responsiblePersonId: values.assignedTo,
        taskCreatorId: user.userInfo.AgentId,
        taskOwnerId: 27,
        taskObserverId: '',
        taskParticipantsId: '',
        startDatetime: moment().format('YYYY-MM-DD') + ' 00:00:00',
        finishDatetime: dueDate.format('YYYY-MM-DD') + ' 00:00:00',
        duaration: '10',
        statusFlag: 0,
        taskStageId: 1,
        ratePerTask: 25,
        unitofTask: 1,
        priorityId: 2,
        actualPoint: '25',
        taskTypeId: 1,
        dueDateTypeId: 0,
        taskFilePath: '',
      };
      const {data} = await axiosRequest(Url.ADD_TASK, Constant.API_REQUEST_METHOD.POST, payload);
      if (!data || data.isSuccess === false || data.success === false) {
        throw new Error(data?.message || 'Unable to save this task. Please try again.');
      }
      if (!mounted.current) return;
      setShowAddTask(false);
      showMessage({message: 'Task saved', type: 'success'});
      await fetchTasks();
    } catch (error) {
      if (mounted.current) {
        Alert.alert('Task not saved', errorMessage(error, 'Please check your connection and try again.'));
      }
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const renderTask = ({item, index}: {item: Task; index: number}) => {
    const label = taskStatus(item);
    const colors = statusColors(label);
    const description = plainText(item.taskDescription);
    const progress = progressValue(item.taskProgressPerc);
    const priority = item.Taskpriority?.trim();
    const priorityColor = priority?.toLowerCase() === 'high' ? '#BB4545'
      : priority?.toLowerCase() === 'medium' ? '#A46D20' : '#64748B';
    return (
      <View style={styles.taskCard}>
        <View style={styles.taskTop}>
          <Text style={styles.taskNumber}>{item.taskId != null ? `#${item.taskId}` : `Task ${index + 1}`}</Text>
          <View style={[styles.badge, {backgroundColor: colors.backgroundColor}]}>
            <Text style={[styles.badgeText, {color: colors.color}]}>{label}</Text>
          </View>
        </View>
        <Text style={styles.taskTitle}>{item.taskTitle || 'Untitled task'}</Text>
        {!!description && <Text numberOfLines={3} style={styles.taskDescription}>{description}</Text>}
        <View style={styles.tagRow}>
          {!!item.TaskStageName && <View style={styles.neutralTag}><Text style={styles.tagText}>Stage: {item.TaskStageName}</Text></View>}
          {!!item.TaskStatus && <View style={styles.neutralTag}><Text style={styles.tagText}>Status: {item.TaskStatus}</Text></View>}
          {!!priority && <View style={styles.neutralTag}><Text style={[styles.tagText, {color: priorityColor}]}>Priority: {priority}</Text></View>}
        </View>
        {!!item.categoryName && <Text style={styles.category}>{item.categoryName}</Text>}
        {!!item.responsiblePerson && <View style={styles.detailRow}><Icon name="person-outline" size={16} color="#718096" /><Text style={styles.detailText}>{item.responsiblePerson}</Text></View>}
        <View style={styles.taskMeta}>
          <View style={styles.detailRow}><Icon name="event" size={15} color="#718096" /><Text style={styles.detailText}>Start: {displayDate(item.startDatetime)}</Text></View>
          <View style={styles.detailRow}><Icon name="schedule" size={15} color="#718096" /><Text style={styles.detailText}>Due: {displayDate(item.finishDatetime)}</Text></View>
        </View>
        {progress !== null && <View style={styles.progressSection}>
          <View style={styles.progressHeading}><Text style={styles.progressLabel}>Progress</Text><Text style={styles.progressLabel}>{progress}%</Text></View>
          <View style={styles.progressTrack} accessibilityRole="progressbar" accessibilityValue={{min: 0, max: 100, now: progress}}>
            <View style={[styles.progressFill, {width: `${progress}%`}]} />
          </View>
        </View>}
        <View style={styles.pointsRow}>
          <View style={styles.pointCell}><Text style={styles.pointLabel}>Actual points</Text><Text style={styles.pointValue}>{item.actualPoint ?? '—'}</Text></View>
          <View style={styles.pointCell}><Text style={styles.pointLabel}>Gain points</Text><Text style={[styles.pointValue, {color: '#21805A'}]}>{item.gainPoint ?? '—'}</Text></View>
          <View style={styles.pointCell}><Text style={styles.pointLabel}>Lose points</Text><Text style={[styles.pointValue, {color: '#BB4545'}]}>{item.losePoint ?? '—'}</Text></View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text accessibilityRole="header" style={styles.heading}>Task list</Text>
          <Text style={styles.subtitle}>Tasks assigned to you</Text>
        </View>
        <TouchableOpacity
          style={styles.addButton}
          accessibilityRole="button"
          accessibilityLabel="Add task"
          onPress={() => {Keyboard.dismiss(); setShowAddTask(true);}}>
          <Icon name="add" size={21} color="#FFFFFF" />
          <Text style={styles.addText}>Add Task</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.controls}>
        <View style={styles.searchBox}>
          <Icon name="search" size={21} color="#8A98AA" />
          <TextInput
            value={search} onChangeText={setSearch} style={styles.searchInput}
            placeholder="Search tasks..." placeholderTextColor="#8A98AA"
            autoCorrect={false} returnKeyType="search" accessibilityLabel="Search tasks"
          />
          {!!search && (
            <TouchableOpacity style={styles.clear} onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="close" size={19} color="#8A98AA" />
            </TouchableOpacity>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statusFilters}>
          {[null, ...statusOptions].map(status => (
            <TouchableOpacity key={status ?? '__all__'}
              style={[styles.filterChip, statusFilter === status && styles.filterChipActive]}
              accessibilityRole="button" accessibilityState={{selected: statusFilter === status}}
              onPress={() => setStatusFilter(status)}>
              <Text style={[styles.filterChipText, statusFilter === status && styles.filterChipTextActive]}>
                {status ?? 'All'} · {status === null ? tasks.length : tasks.filter(task => taskStatus(task) === status).length}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {!!loadError && (
        <View style={styles.errorBox}>
          <Text accessibilityRole="alert" style={styles.errorText}>{loadError}{tasks.length ? '\nPreviously loaded tasks are shown below.' : ''}</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={() => void fetchTasks()}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={styles.listHeading}>
        <Text style={styles.listLabel}>{search.trim() || statusFilter !== null ? 'Filtered tasks' : 'Tasks'}</Text>
        <Text style={styles.count}>{visibleTasks.length}</Text>
        {loading && <ActivityIndicator style={styles.listSpinner} size="small" color={BLUE} />}
      </View>
      <FlatList
        data={visibleTasks}
        keyExtractor={(item, index) => String(item.taskId ?? `task-${index}`)}
        renderItem={renderTask}
        refreshing={refreshing}
        onRefresh={() => void fetchTasks(true)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            {loading ? <ActivityIndicator size="large" color={BLUE} /> : (
              <>
                <View style={styles.emptyIcon}><Icon name="assignment" size={31} color={BLUE} /></View>
                <Text style={styles.emptyTitle}>{loadError ? 'Tasks unavailable' : search.trim() || statusFilter !== null ? 'No matching tasks' : 'No tasks found'}</Text>
                <Text style={styles.emptyText}>{loadError ? 'Retry to load your task list.' : search.trim() || statusFilter !== null ? 'Try a different search or status filter.' : 'No assigned tasks were returned. Pull down to refresh or add a task.'}</Text>
                {!loadError && !search.trim() && statusFilter === null && (
                  <TouchableOpacity style={styles.emptyButton} onPress={() => setShowAddTask(true)} accessibilityRole="button">
                    <Text style={styles.emptyButtonText}>Add your first task</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        }
      />

      <Modal visible={showAddTask} animationType="slide" onRequestClose={closeAddTask}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text accessibilityRole="header" style={styles.modalTitle}>Add task</Text>
            <TouchableOpacity style={styles.modalClose} disabled={saving} onPress={closeAddTask} accessibilityRole="button" accessibilityLabel="Close add task">
              <Icon name="close" size={24} color="#18243B" />
            </TouchableOpacity>
          </View>
          <View style={styles.formContent}>
            <AddTaskForm onSubmit={addTask} onClose={closeAddTask} />
          </View>
          {saving && (
            <View style={styles.savingOverlay} accessibilityViewIsModal>
              <View style={styles.savingCard}>
                <ActivityIndicator color={BLUE} size="large" />
                <Text accessibilityRole="alert" style={styles.savingText}>Saving task...</Text>
              </View>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

export default TaskListScreen;

const styles = StyleSheet.create({
  badge: {paddingVertical: 5, paddingHorizontal: 9, borderRadius: 7, maxWidth: '78%'},
  badgeText: {fontSize: 10, fontWeight: '600'},
  tagRow: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 11},
  neutralTag: {backgroundColor: '#F5F7FA', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, marginRight: 6, marginBottom: 6},
  tagText: {fontSize: 10, color: '#64748B'},
  category: {fontSize: 11, fontWeight: '600', color: '#47638F', marginTop: 4, marginBottom: 6},
  detailRow: {flexDirection: 'row', alignItems: 'flex-start', marginTop: 6},
  detailText: {flex: 1, marginLeft: 7, fontSize: 11, lineHeight: 17, color: '#718096'},
  progressSection: {marginTop: 15},
  progressHeading: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7},
  progressLabel: {fontSize: 10, color: '#718096'},
  progressTrack: {height: 5, borderRadius: 4, backgroundColor: '#EAF0FA', overflow: 'hidden'},
  progressFill: {height: 5, borderRadius: 4, backgroundColor: BLUE},
  pointsRow: {flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#F0F3F7', marginTop: 15, paddingTop: 12},
  pointCell: {flex: 1, paddingRight: 6},
  pointLabel: {fontSize: 9, color: '#8A98AA'},
  pointValue: {fontSize: 14, fontWeight: '600', color: '#334155', marginTop: 4},
  statusFilters: {paddingTop: 13, paddingBottom: 2},
  filterChip: {minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: '#E3E9F1', borderRadius: 20, marginRight: 8},
  filterChipActive: {backgroundColor: '#EFF3FF', borderColor: '#C2D2FF'},
  filterChipText: {fontSize: 11, color: '#718096'},
  filterChipTextActive: {color: BLUE, fontWeight: '600'},
  screen: {flex: 1, backgroundColor: '#F5F7FB'},
  header: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20, backgroundColor: '#FFFFFF'},
  headerCopy: {flex: 1, paddingRight: 12},
  heading: {fontSize: 25, letterSpacing: -0.6, fontWeight: '700', color: '#18243B'},
  subtitle: {fontSize: 12, color: '#718096', marginTop: 5, lineHeight: 18},
  addButton: {minHeight: 46, borderRadius: 11, paddingHorizontal: 13, backgroundColor: BLUE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center'},
  addText: {fontSize: 12, fontWeight: '700', color: '#FFFFFF', marginLeft: 4},
  controls: {backgroundColor: '#FFFFFF', paddingHorizontal: 20, paddingBottom: 17, borderBottomWidth: 1, borderBottomColor: '#E8EDF5'},
  searchBox: {minHeight: 49, paddingLeft: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F7F9FC', borderWidth: 1, borderColor: '#E3E9F1', borderRadius: 11},
  searchInput: {flex: 1, minWidth: 0, minHeight: 49, paddingVertical: 11, paddingHorizontal: 9, color: '#18243B', fontSize: 14},
  clear: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  disabled: {opacity: 0.5},
  listHeading: {paddingHorizontal: 20, paddingTop: 19, paddingBottom: 12, flexDirection: 'row', alignItems: 'center'},
  listLabel: {fontSize: 14, fontWeight: '600', color: '#334155'},
  count: {backgroundColor: '#E7EDFA', color: '#47638F', borderRadius: 7, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8, fontSize: 11},
  listSpinner: {marginLeft: 'auto'},
  listContent: {paddingHorizontal: 20, paddingBottom: 28, flexGrow: 1},
  taskCard: {backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4EAF3', borderRadius: 14, padding: 17, marginBottom: 12},
  taskTop: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12},
  taskIcon: {width: 33, height: 33, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFF3FF'},
  taskNumber: {fontSize: 10, color: '#8A98AA'},
  taskTitle: {fontSize: 15, fontWeight: '600', color: '#18243B', lineHeight: 22},
  taskDescription: {fontSize: 12, color: '#718096', lineHeight: 19, marginTop: 7},
  taskMeta: { marginTop: 15, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F0F3F7'},
  dueText: {fontSize: 11, color: '#718096', marginLeft: 6},
  empty: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 15},
  emptyIcon: {width: 63, height: 63, borderRadius: 20, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center', marginBottom: 17},
  emptyTitle: {fontSize: 17, color: '#334155', fontWeight: '600'},
  emptyText: {fontSize: 12, color: '#718096', textAlign: 'center', lineHeight: 20, marginTop: 8},
  emptyButton: {minHeight: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', marginTop: 16},
  emptyButtonText: {fontSize: 12, fontWeight: '600', color: BLUE},
  errorBox: {marginHorizontal: 20, marginTop: 15, padding: 12, backgroundColor: '#FFF1EF', borderRadius: 10},
  errorText: {fontSize: 12, lineHeight: 19, color: '#A44E43'},
  retry: {minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start'},
  retryText: {fontSize: 12, color: BLUE, fontWeight: '600'},
  modalScreen: {flex: 1, backgroundColor: '#FFFFFF'},
  modalHeader: {paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#E8EDF5'},
  modalTitle: {fontSize: 19, fontWeight: '700', color: '#18243B'},
  modalClose: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  formContent: {flex: 1},
  savingOverlay: {...StyleSheet.absoluteFillObject, backgroundColor: '#FFFFFFC0', alignItems: 'center', justifyContent: 'center'},
  savingCard: {padding: 25, borderRadius: 15, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3E9F1', alignItems: 'center'},
  savingText: {fontSize: 13, marginTop: 13, color: '#334155'},
});
