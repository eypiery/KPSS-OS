/**
 * @fileoverview DTO converters adapting Social Service contracts to legacy UI interfaces.
 * Preserves 100% backward-compatibility for Social UI components during cutover.
 */

import type {
  SocialProfileDto,
  SocialPostDto,
  SocialCommentDto,
  SocialNotificationDto,
} from "@kpss/contracts";
import type { SocialPost, PostType } from "@/application/social/posts";
import type { SafeComment } from "@/application/social/comments";
import type { SocialProfile } from "@/application/social/profile";
import type { SafeNotification, NotificationType } from "@/application/social/notifications";

export function dtoToSocialPost(dto: SocialPostDto): SocialPost {
  return {
    id: dto.id,
    postType: dto.type === "topic_completion" ? "topic_completed" : (dto.type as PostType),
    verified: dto.type !== "manual",
    caption: dto.caption ?? null,
    visibility: dto.visibility,
    verifiedSnapshot: null,
    subjectId: null,
    topicId: null,
    createdAt: new Date(dto.createdAt),
    likesCount: dto.likesCount,
    commentsCount: dto.commentsCount,
    viewerHasLiked: Boolean(dto.isLiked),
    viewerHasBookmarked: Boolean(dto.isBookmarked),
    author: {
      userId: dto.authorId,
      username: dto.authorUsername,
      displayName: dto.authorDisplayName ?? null,
      avatarUrl: dto.authorAvatarUrl ?? null,
    },
  };
}

export function dtoToSafeComment(dto: SocialCommentDto, postAuthorId?: string): SafeComment {
  return {
    id: dto.id,
    body: dto.text,
    createdAt: new Date(dto.createdAt),
    isPostAuthor: postAuthorId ? dto.authorId === postAuthorId : false,
    author: {
      userId: dto.authorId,
      username: dto.authorUsername,
      displayName: dto.authorDisplayName ?? null,
      avatarUrl: dto.authorAvatarUrl ?? null,
    },
  };
}

export function dtoToSocialProfile(dto: SocialProfileDto): SocialProfile {
  return {
    userId: dto.userId,
    username: dto.username,
    displayName: dto.displayName ?? null,
    bio: dto.bio ?? null,
    avatarUrl: dto.avatarUrl ?? null,
    accountVisibility: "public",
    followersCount: dto.followersCount,
    followingCount: dto.followingCount,
    createdAt: new Date(dto.createdAt),
  };
}

export function dtoToSafeNotification(dto: SocialNotificationDto): SafeNotification {
  const notifType: NotificationType =
    dto.type === "like"
      ? "post_liked"
      : dto.type === "comment"
      ? "post_commented"
      : "follow_accepted";

  return {
    id: dto.id,
    type: notifType,
    createdAt: new Date(dto.createdAt),
    readAt: dto.isRead ? new Date(dto.createdAt) : null,
    postId: dto.postId ?? null,
    commentId: dto.commentId ?? null,
    actor: {
      userId: dto.actorId,
      username: dto.actorUsername,
      displayName: null,
      avatarUrl: null,
    },
    target: dto.postId ? { kind: "post", postId: dto.postId } : null,
    targetAvailable: true,
  };
}
