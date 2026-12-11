import type { NoteBlock } from "../notes/note-document.js";
import type { UserPlaylistVideoWithVideo, UserVideoWithVideo, VideoResponse } from "./video.types.js";

export function toVideoResponse(userPlaylistVideo: UserPlaylistVideoWithVideo): VideoResponse {
  return {
    youtubeVideoId: userPlaylistVideo.video.youtubeVideoId,
    title: userPlaylistVideo.video.title,
    url: userPlaylistVideo.video.url,
    thumbnail: userPlaylistVideo.video.thumbnail,
    duration: userPlaylistVideo.video.duration,
    orderIndex: userPlaylistVideo.orderIndex,
    isCompleted: userPlaylistVideo.isCompleted,
    isExcluded: userPlaylistVideo.isDeleted,
    isUnavailable: userPlaylistVideo.isUnavailable,
    channelTitle: userPlaylistVideo.video.channelTitle,
    noteContent: (userPlaylistVideo.note?.content as unknown as NoteBlock[] | undefined) ?? null,
    noteRevision: userPlaylistVideo.note?.revision ?? 0,
    noteFormatVersion: 1,
    wordCount: userPlaylistVideo.note?.wordCount ?? 0,
  };
}

export function toStandaloneVideoResponse(userVideo: UserVideoWithVideo): VideoResponse {
  return {
    youtubeVideoId: userVideo.video.youtubeVideoId,
    title: userVideo.video.title,
    url: userVideo.video.url,
    thumbnail: userVideo.video.thumbnail,
    duration: userVideo.video.duration,
    orderIndex: null,
    isCompleted: userVideo.isCompleted,
    isExcluded: false,
    isUnavailable: false,
    channelTitle: userVideo.video.channelTitle,
    noteContent: (userVideo.note?.content as unknown as NoteBlock[] | undefined) ?? null,
    noteRevision: userVideo.note?.revision ?? 0,
    noteFormatVersion: 1,
    wordCount: userVideo.note?.wordCount ?? 0,
  };
}
