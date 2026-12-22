import { baseApi } from '../base-api';
import {
  readNotificationPage,
  readUnreadCount,
  type NotificationPage,
} from '@/domain/notifications';

// The in-app notification center. The same endpoints feed the dashboard's bell.
export const notificationsApi = baseApi.injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (build) => ({
    // Keyed by user so one account never sees another's cached list.
    notificationFeed: build.infiniteQuery<NotificationPage, string, number>({
      infiniteQueryOptions: {
        initialPageParam: 1,
        getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
      },
      query: ({ pageParam }) => ({
        url: 'notifications',
        params: { page: pageParam, pageSize: 20 },
      }),
      transformResponse: (data, _meta, args) => readNotificationPage(data, args.pageParam, 20),
      providesTags: ['Notifications'],
    }),
    unreadNotifications: build.query<number, string>({
      query: () => ({ url: 'notifications/unread-count' }),
      transformResponse: (data) => readUnreadCount(data),
      providesTags: ['Notifications'],
    }),
    markNotificationRead: build.mutation<unknown, number>({
      query: (id) => ({ url: `notifications/${encodeURIComponent(id)}/read`, method: 'PUT' }),
      invalidatesTags: ['Notifications'],
    }),
    markAllNotificationsRead: build.mutation<unknown, void>({
      query: () => ({ url: 'notifications/read-all', method: 'PUT' }),
      invalidatesTags: ['Notifications'],
    }),
  }),
});
export const {
  useNotificationFeedInfiniteQuery,
  useUnreadNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} = notificationsApi;
