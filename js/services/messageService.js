// ============================================================
// Private messaging between buyers and artists.
// Row Level Security makes sure only the two people in a conversation can read it.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { prepareImageForUpload } from "../utils/imageProcessing.js";

const MESSAGE_IMAGE_BUCKET = "message-images"; // private bucket created by database/message_features.sql
const SIGNED_URL_SECONDS = 3600;

const CONVERSATION_COLUMNS = "id, buyer_id, artist_id, other_name, other_avatar_url, last_message, last_message_at, unread_count";

// The logged-in user's conversations, newest first. Returns { conversations, error }.
export async function getMyConversations() {
  const { data, error } = await supabase
    .from("my_conversations")
    .select(CONVERSATION_COLUMNS)
    .order("last_message_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Could not load conversations:", error.message);
    return { conversations: [], error: "Couldn’t load your messages. Try again in a few minutes." };
  }
  return { conversations: data, error: null };
}

// One conversation by id (null if it does not exist or is not yours). Returns { conversation, error }.
export async function getConversationById(id) {
  const { data, error } = await supabase
    .from("my_conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Could not load conversation:", error.message);
    return { conversation: null, error: "Couldn’t load this conversation. Try again in a few minutes." };
  }
  return { conversation: data, error: null };
}

// The existing conversation between the logged-in buyer and an artist, if any.
// Returns { conversation, error }.
export async function findConversationWithArtist(artistId) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { conversation: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("my_conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("buyer_id", user.id)
    .eq("artist_id", artistId)
    .maybeSingle();

  if (error) {
    console.error("Could not look up conversation:", error.message);
    return { conversation: null, error: "Couldn’t load this conversation. Try again in a few minutes." };
  }
  return { conversation: data, error: null };
}

// The existing conversation between the logged-in artist and a buyer, if any.
// Returns { conversation, error }.
export async function findConversationWithBuyer(buyerId) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { conversation: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("my_conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("artist_id", user.id)
    .eq("buyer_id", buyerId)
    .maybeSingle();

  if (error) {
    console.error("Could not look up conversation:", error.message);
    return { conversation: null, error: "Couldn’t load this conversation. Try again in a few minutes." };
  }
  return { conversation: data, error: null };
}

// All messages in a conversation, oldest first. Returns { messages, error }.
export async function getMessages(conversationId) {
  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, body, kind, created_at, read_at, reply_to_id, image_path")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(500);

  if (error) {
    console.error("Could not load messages:", error.message);
    return { messages: [], error: "Couldn’t load messages. Try again in a few minutes." };
  }
  return { messages: data, error: null };
}

// Send a message. Buyers can start a NEW conversation by passing artistId instead of conversationId.
// Optional: replyToId (the message being replied to) and imageFile (a picture, checked and re-saved
// before upload). Either body or imageFile is needed. Returns { conversationId, error }.
export async function sendMessage({ conversationId, artistId, body, replyToId = null, imageFile = null }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { conversationId: null, error: "You are not logged in." };

  // Check the picture first so a bad file does not start an empty conversation
  let prepared = null;
  if (imageFile) {
    const result = await prepareImageForUpload(imageFile, { maxDimension: 1600 });
    if (result.error) return { conversationId, error: result.error };
    prepared = result.file;
  }

  let id = conversationId;

  // Start a new conversation if needed (the database only allows buyers to do this, with artists)
  if (!id) {
    const { data, error } = await supabase
      .from("conversations")
      .insert({ buyer_id: user.id, artist_id: artistId })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        // Already exists (for example, opened in two tabs): use the existing one
        const { conversation } = await findConversationWithArtist(artistId);
        if (conversation) id = conversation.id;
      }
      if (!id) {
        console.error("Could not start conversation:", error.message);
        return { conversationId: null, error: "Couldn’t start the conversation. You can only message artists." };
      }
    } else {
      id = data.id;
    }
  }

  // Upload the picture to <conversation id>/<my id>/<random name>
  let imagePath = null;
  if (prepared) {
    const extension = prepared.type === "image/webp" ? "webp" : "jpg";
    imagePath = id + "/" + user.id + "/" + crypto.randomUUID() + "." + extension;
    const { error: uploadError } = await supabase.storage
      .from(MESSAGE_IMAGE_BUCKET)
      .upload(imagePath, prepared, { contentType: prepared.type, upsert: false });
    if (uploadError) {
      console.error("Could not upload message picture:", uploadError.message);
      return { conversationId: id, error: "Your picture could not be uploaded. Try again." };
    }
  }

  const row = { conversation_id: id, sender_id: user.id, body };
  if (replyToId) row.reply_to_id = replyToId;
  if (imagePath) row.image_path = imagePath;

  const { error: messageError } = await supabase.from("messages").insert(row);

  if (messageError) {
    console.error("Could not send message:", messageError.message);
    if (imagePath) await supabase.storage.from(MESSAGE_IMAGE_BUCKET).remove([imagePath]);
    return { conversationId: id, error: "Your message could not be sent. Try again." };
  }
  return { conversationId: id, error: null };
}

// Temporary links for message pictures (the bucket is private).
// Returns { urls: { [path]: url }, error }.
export async function getMessageImageUrls(paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return { urls: {}, error: null };

  const { data, error } = await supabase.storage
    .from(MESSAGE_IMAGE_BUCKET)
    .createSignedUrls(unique, SIGNED_URL_SECONDS);

  if (error) {
    console.error("Could not load message pictures:", error.message);
    return { urls: {}, error: "Couldn’t load some pictures." };
  }
  const urls = {};
  data.forEach((item) => { if (item.signedUrl) urls[item.path] = item.signedUrl; });
  return { urls, error: null };
}

// Mark the other person's messages in this conversation as read.
export async function markConversationRead(conversationId) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { error } = await supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .neq("sender_id", user.id)
    .is("read_at", null);

  if (error) console.error("Could not mark messages as read:", error.message);
}

// Total unread messages across all conversations (for the navigation badge).
export async function getUnreadCount() {
  const { conversations, error } = await getMyConversations();
  if (error) return 0;
  return conversations.reduce((total, c) => total + (c.unread_count || 0), 0);
}
