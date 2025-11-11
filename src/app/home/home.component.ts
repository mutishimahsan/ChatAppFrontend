import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { UserService } from '../service/user.service';
import { MessageService } from '../service/message.service';
import { HubConnection, HubConnectionBuilder } from '@microsoft/signalr';
import { environment } from '../../environments/environment';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ViewChild, ElementRef } from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { EncryptionService } from '../service/encryption.service';
import { FormatMessageTimePipe } from '../pipes/format-message-time.pipe';

const AI_USER: ChatUser = {
  id: 'AI',
  firstName: 'AI',
  lastName: 'Assistant',
  email: 'ai@chatapp.com',
  userName: 'AI Assistant',
  publicKey: '', // No public key needed for AI
  isActive: false,
  isContact: true, // Always a contact
  isOnline: true, // Always online
  isBlockedByMe: false,
  amIBlockedByThisUser: false
};

interface ChatUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  userName: string;
  publicKey: string;
  isActive: boolean;
  isContact: boolean;
  isOnline: boolean;
  lastMessage?: {
    displayText: string;
    messageDate: Date;
    isSender: boolean;
  };
  isBlockedByMe: boolean;
  amIBlockedByThisUser: boolean;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule, FormatMessageTimePipe],
  providers: [DatePipe],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css'
})
export class HomeComponent {
  loggedInUser = JSON.parse(localStorage.getItem("login-user") || 'null');
  users: any[] = [];
  chatUser: ChatUser | null = null;
  isAiTyping: boolean = false;

  aiLastMessage?: { displayText: string; messageDate: Date };

  blockedUsers: any[] = [];
  showBlockedUsersModal = false;

  messages: any[] = [];
  displayMessages: any[] = [];
  message!: string;
  hubConnection!: HubConnection;

  connectedUsers: any[] = []
  searchText: string = '';
  selectedFile: File | null = null;
  filteredUserList: any[] = [];

  isTyping = false;
  typingTimeout: any;

  private searchSubject = new Subject<string>();
  private destroy$ = new Subject<void>();

  isDelivered?: boolean;
  isSeen?: boolean;

  fileTooLarge = false;
  maxFileSizeMB = 50;
  fileWarningTimeout: any;
  filePreviewUrl: string | null = null;

  pendingInvites: any[] = [];
  contacts: any[] = [];
  showInviteDialog = false;
  inviteEmail = '';
  viewMode: 'contacts' | 'invite' = 'contacts';

  isRecording = false;
  mediaRecorder: MediaRecorder | null = null;
  audioChunks: Blob[] = [];
  recordingTime = 0;
  maxRecordingTime = 60; // Max 60 seconds
  recordingInterval: any;
  audioContext: AudioContext | null = null;
  audioElement: HTMLAudioElement | null = null;

  @ViewChild('chatContainer') private chatContainer!: ElementRef;

  constructor(
    private router: Router,
    private service: UserService,
    private messageService: MessageService,
    private encryptionService: EncryptionService
  ) { }

  ngOnInit() {
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      takeUntil(this.destroy$)
    ).subscribe(searchText => {
      this.filteredUserList = this.filterUsers(searchText);
    });

    this.loadUsers();
    this.loadInitialBlocklist();
    this.initializeMessages();
    this.initializeSignalR();
    this.fetchContactsAndUpdateUsers();
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();

    if (this.fileWarningTimeout) {
      clearTimeout(this.fileWarningTimeout);
    }

    if (this.typingTimeout) {
      clearTimeout(this.typingTimeout);
    }
  }

  get safeChatUser(): ChatUser {
    if (!this.chatUser) {
      throw new Error('chatUser is null');
    }
    return this.chatUser;
  }

  openBlockedUsersModal() {
    // Refresh the list every time the modal is opened to ensure it's up-to-date
    this.loadInitialBlocklist(); 
    this.showBlockedUsersModal = true;
  }
  
  // ✅ ADD: Method to close the modal
  closeBlockedUsersModal() {
    this.showBlockedUsersModal = false;
  }
  
  // ✅ MODIFY: Update the unblockUser method to give instant UI feedback in the modal
  unblockUser(userId: string) {
    this.messageService.unblockUser(userId).subscribe(() => {
      console.log(`Unblocked ${userId}`);
      // Manually remove the user from the local array to update the modal UI instantly
      this.blockedUsers = this.blockedUsers.filter(u => u.id !== userId);
      // The SignalR event will still fire and update the main chatUser's state in the background
    });
  }

  private updateAiLastMessage() {
    const lastMsg = this.messages
      .filter(m => m.sender === 'AI' || m.receiver === 'AI')
      .sort((a, b) => new Date(b.messageDate).getTime() - new Date(a.messageDate).getTime())[0];

    if (lastMsg) {
      let displayText = lastMsg.content;
      this.aiLastMessage = {
        displayText: displayText,
        messageDate: lastMsg.messageDate
      };
    }
  }

  switchView(mode: 'contacts' | 'invite' ) {
    this.viewMode = mode;
    this.applyUserFilter();
  }

  private loadInitialBlocklist() {
    this.messageService.getBlockedUsers().subscribe(users => {
      this.blockedUsers = users;
      // Update the status for all loaded users
      this.updateAllUserBlockStatus();
    });
  }

  private updateAllUserBlockStatus() {
    this.users.forEach(user => {
      user.isBlockedByMe = this.blockedUsers.some(b => b.id === user.id);
      // 'amIBlockedByThisUser' will be handled by SignalR
    });
  }

  blockCurrentUser() {
    if (!this.chatUser) return;
    this.messageService.blockUser(this.chatUser.id).subscribe(() => {
      console.log(`Blocked ${this.chatUser?.firstName}`);
      // The UI will update automatically via the SignalR event
    });
  }

  // unblockUser(userId: string) {
  //   this.messageService.unblockUser(userId).subscribe(() => {
  //     console.log(`Unblocked ${userId}`);
  //     // The UI will update automatically via the SignalR event
  //   });
  // }

  sendInvite() {
    if (!this.inviteEmail) return;

    this.messageService.sendInvite({
      senderId: this.loggedInUser.id,
      receiverEmail: this.inviteEmail
    }).subscribe({
      next: () => {
        alert('Invite sent successfully');
        this.showInviteDialog = false;
        this.inviteEmail = '';
      },
      error: (err) => {
        console.error('Failed to send invite', err);
        alert('Failed to send invite: ' + err.error);
      }
    });
  }

  respondToInvite(inviteId: string, accept: boolean) {
    this.messageService.respondToInvite({
      inviteId,
      isAccepted: accept
    }).subscribe({
      next: () => {
        this.pendingInvites = this.pendingInvites.filter(i => i.id !== inviteId);
        if (accept) {
          this.fetchContactsAndUpdateUsers();  // ✅ NEW FUNCTION
          alert('Invite accepted successfully!');
        } else {
          alert('Invite declined');
        }
      },
      error: (err) => {
        console.error('Failed to respond to invite', err);
        alert('Failed to respond to invite. Please try again.');
      }
    });
  }

  private updateUserLastMessage(userId: string) {
    const user = this.users.find(u => u.id === userId);
    if (!user) return;

    // Find the very last message exchanged with this user
    const lastMsg = this.messages
      .filter(m => m.sender === userId || m.receiver === userId)
      .sort((a, b) => new Date(b.messageDate).getTime() - new Date(a.messageDate).getTime())[0];

    if (lastMsg) {
      let displayText = '';
      // Create a user-friendly display text
      if (lastMsg.isVoiceMessage) {
        displayText = '🎤 Voice Message';
      } else if (lastMsg.fileUrl) {
        // Extract filename from URL
        const fileName = lastMsg.fileUrl.split('/').pop() || 'File';
        displayText = `📎 ${fileName}`;
      } else {
        displayText = lastMsg.content;
      }

      user.lastMessage = {
        displayText: displayText,
        messageDate: lastMsg.messageDate,
        isSender: lastMsg.sender === this.loggedInUser.id,
      };
    }
  }

  private fetchContactsAndUpdateUsers() {
    this.messageService.getContacts(this.loggedInUser.id).subscribe({
      next: (contacts: any[]) => {
        this.contacts = contacts;

        // Attach last message time for sorting
        this.contacts.forEach(contact => {
          const lastMsg = this.messages
            .filter(m =>
              (m.sender === this.loggedInUser.id && m.receiver === contact.id) ||
              (m.sender === contact.id && m.receiver === this.loggedInUser.id)
            )
            .sort((a, b) => new Date(b.messageDate).getTime() - new Date(a.messageDate).getTime())[0];

          contact.lastMessageDate = lastMsg ? new Date(lastMsg.messageDate) : new Date(0);
        });

        this.contacts.sort((a, b) =>
          new Date(b.lastMessageDate).getTime() - new Date(a.lastMessageDate).getTime()
        );

        // Only filter users if users are already loaded
        if (this.users && this.users.length > 0) {
          this.filteredUserList = this.users
            .filter((user: any) => this.contacts.some(c => c.id === user.id))
            .sort((a: any, b: any) => {
              const aContact = this.contacts.find(c => c.id === a.id);
              const bContact = this.contacts.find(c => c.id === b.id);
              return new Date(bContact?.lastMessageDate).getTime() - new Date(aContact?.lastMessageDate).getTime();
            });

          this.users.forEach((user: any) => {
            user.isContact = this.contacts.some(c => c.id === user.id);
          });

          if (this.chatUser) {
            const updated = this.users.find((u: any) => u.id === this.safeChatUser.id);
            if (updated) this.chatUser.isContact = updated.isContact;
          }

          this.sortUserList();
          this.applyUserFilter(); // ✅ moved inside conditional block
        }
      },
      error: err => {
        console.error('Failed to fetch contacts', err);
      }
    });
  }


  private initializeMessages() {
    this.messageService.getUserMessages(this.loggedInUser.id).subscribe((items: any[]) => {
      if (items) {
        // Decrypt the historical messages
        this.messages = items.map((msg: any) => {
          const type = msg.receiver === this.loggedInUser.id ? 'received' : 'sent';
          let decryptedContent = "⚠️ Could not decrypt message.";

          // Determine which key to use for decryption
          const encryptedKey = (type === 'received') ? msg.encryptedKey : msg.senderEncryptedKey;

          if (encryptedKey) {
            const symmetricKey = this.encryptionService.decryptSymmetricKey(encryptedKey);
            if (symmetricKey && msg.content) {
              decryptedContent = this.encryptionService.decryptMessage(msg.content, symmetricKey);
            }
          } else {
            // Handle messages sent before this feature was added
            decryptedContent = msg.content;
          }

          return {
            ...msg,
            type: type,
            content: decryptedContent, // Use the decrypted content
            messageDate: new Date(new Date(msg.messageDate).getTime() - new Date().getTimezoneOffset() * 60000)
          };
        }).sort((a, b) => new Date(a.messageDate).getTime() - new Date(b.messageDate).getTime());

        // After decrypting all messages, update the last message for each user
        this.users.forEach(user => this.updateUserLastMessage(user.id));

        this.updateAiLastMessage();

        // Re-sort the contact list based on the new last message time
        this.sortUserList();

        // If a chat is already open, update its display
        if (this.chatUser) {
          this.updateDisplayMessages();
          this.scrollToBottom();
        }
      }
    });
  }

  private loadUsers(): Promise<void> {
    return new Promise((resolve) => {
      this.service.getAll().subscribe({
        next: (users: any) => {
          this.users = users
            .filter((user: any) => user.id !== this.loggedInUser.id) // Exclude current user
            .map((user: any) => ({
              ...user,
              isActive: false,
              isTyping: false,
              isOnline: false
            }));
          console.log('Loaded users with IDs:', this.users.map(u => u.id));
          resolve();
        },
        error: (err) => {
          console.error('User load error:', err);
          resolve();
        }
      });
    });
  }

  private initializeSignalR() {
    this.hubConnection = new HubConnectionBuilder()
      .withUrl(environment.chatHubUrl, {
        accessTokenFactory: () => localStorage.getItem("token") || ''
      })
      .withAutomaticReconnect()
      .build();

    this.setupSignalREvents();

    this.hubConnection.start()
      .then(() => {
        return this.hubConnection.invoke("GetOnlineUsers");
      })
      .then((onlineUsers: any[]) => {
        // Normalize property names to use 'UserId'
        this.connectedUsers = onlineUsers.map(user => ({
          UserId: user.userId || user.UserId, // Handle both cases
          ...user
        }));
        return this.hubConnection.invoke("PublishUserOnConnect",
          this.loggedInUser.id,
          this.loggedInUser.firstName,
          this.loggedInUser.userName
        );
      })
      .then(() => {
        this.updateOnlineStatus();
      })
      .catch(err => console.error('Connection failed:', err));
  }

  private updateOnlineStatus() {
    if (!this.users || !this.connectedUsers) {
      console.warn('Cannot update status - missing data');
      return;
    }

    // Create a map for quick lookup
    const connectedIds = new Set(this.connectedUsers.map(u => u.UserId));

    this.users.forEach(user => {
      const wasOnline = user.isOnline;
      user.isOnline = connectedIds.has(user.id);

      if (wasOnline !== user.isOnline) {
        console.log(`User ${user.id} status changed to ${user.isOnline ? 'online' : 'offline'}`);
      }
    });

    // Force UI update
    this.filteredUserList = [...this.filteredUserList];
  }

  private setupSignalREvents() {
    this.hubConnection.on("BroadcastUserOnConnect", (users: any[]) => {
      // Normalize property names
      this.connectedUsers = users.map(user => ({
        UserId: user.userId || user.UserId, // Handle both cases
        ...user
      }));
      this.makeItOnline();
    });

    // Connection State Events
    this.hubConnection.onreconnecting(() => {
      console.log('[SignalR] Connection lost - marking all offline');
      this.users.forEach(user => user.isOnline = false);
      this.filteredUserList = [...this.filteredUserList]; // Force UI update
    });

    this.hubConnection.onreconnected((connectionId?: string) => {
      console.log('[SignalR] Reconnected with ID:', connectionId || 'unknown');
      this.hubConnection.invoke("GetOnlineUsers")
        .then((users: any[]) => {
          this.connectedUsers = users;
          this.makeItOnline();
        });
    });

    // Message Events
    this.hubConnection.on('BroadCastDeleteMessage', (connectionId, message) => {
      const deletedMessage = this.messages.find(x => x.id === message.id);
      if (deletedMessage) {
        deletedMessage.isReceiverDeleted = message.isReceiverDeleted;
        deletedMessage.isSenderDeleted = message.isSenderDeleted;
        if (deletedMessage.isReceiverDeleted && deletedMessage.receiver === this.chatUser?.id) {
          this.updateDisplayMessages();
        }
      }
    });

    this.hubConnection.on('ReceiveDM', (message) => {
      console.log('[SignalR] New message received:', message);
      this.handleNewMessage(message);
    });

    this.hubConnection.on('ReceiveTypingNotification', (senderId: string) => {
      console.log('[SignalR] Typing notification from:', senderId);
      this.handleTypingNotification(senderId);
    });

    this.hubConnection.on('UpdateSeenStatus', (receiverId: string) => {
      console.log('[SignalR] Messages seen by:', receiverId);
      this.updateSeenStatus(receiverId);
    });

    // Invite Events
    this.hubConnection.on('ReceiveInvite', (invite) => {
      console.log('[SignalR] New invite received:', invite);
      this.pendingInvites.push(invite);
      // Optional: Show toast notification
      alert(`New invite from ${invite.senderName}`);
    });

    this.hubConnection.on('InviteResponse', (response) => {
      console.log('[SignalR] Invite response:', response);
      this.pendingInvites = this.pendingInvites.filter(i => i.id !== response.id);

      if (response.isAccepted) {
        alert('Invite was accepted!');
        this.fetchContactsAndUpdateUsers();
      } else {
        alert('Invite was declined');
      }
    });

    this.hubConnection.on("BlockStatusChanged", (data: { blockerId: string, blockedId: string, isBlocked: boolean }) => {
      const loggedInId = this.loggedInUser.id;
      let userToUpdate: ChatUser | undefined;

      // Determine if I am the blocker or the one being blocked
      if (data.blockerId === loggedInId) {
        userToUpdate = this.users.find(u => u.id === data.blockedId);
        if (userToUpdate) {
          userToUpdate.isBlockedByMe = data.isBlocked;
        }
      } else if (data.blockedId === loggedInId) {
        userToUpdate = this.users.find(u => u.id === data.blockerId);
        if (userToUpdate) {
          userToUpdate.amIBlockedByThisUser = data.isBlocked;
        }
      }

      // Refresh the list of users I have blocked
      this.loadInitialBlocklist();
    });

    // Error Handling
    this.hubConnection.onclose((error) => {
      if (error) {
        console.error('[SignalR] Connection closed with error:', error);
      }
      this.users.forEach(user => user.isOnline = false);
    });
  }

  private handleNewMessage(message: any) {
    // Check if it's a confirmation for an optimistic message we already displayed
    const existingMessage = message.clientMessageId
      ? this.messages.find(m => m.clientMessageId === message.clientMessageId)
      : null;

    if (existingMessage) {
      // IT'S A CONFIRMATION. Update the existing message.
      existingMessage.isDelivered = true;
      existingMessage.id = message.id; // Update with the real ID from the database
      existingMessage.messageDate = new Date(message.messageDate); // Sync with server time
      existingMessage.fileUrl = message.fileUrl; // Get the permanent server URL for the file
    } else {
      // IT'S A NEW MESSAGE from another user. Decrypt and add it.
      message.type = message.sender === this.loggedInUser.id ? 'sent' : 'received';
      message.messageDate = new Date(message.messageDate);

      // When a real message from the AI arrives, stop the typing indicator
      if (message.sender === 'AI') {
        this.isAiTyping = false;
      }

      // DECRYPTION LOGIC (only for received messages from other USERS, not the AI)
      if (message.type === 'received' && message.content && message.sender !== 'AI') {
        const symmetricKey = this.encryptionService.decryptSymmetricKey(message.encryptedKey);

        if (symmetricKey) {
          message.content = this.encryptionService.decryptMessage(message.content, symmetricKey);
        } else {
          message.content = "⚠️ Could not decrypt message.";
          console.error("Failed to decrypt message:", message.id);
        }
      }

      this.messages.push(message);
    }

    // Determine which user's contact info to update
    const contactId = message.sender === this.loggedInUser.id ? message.receiver : message.sender;
    // Check if the message is for the AI or a regular user
    if (contactId === 'AI') {
      this.updateAiLastMessage(); // <-- ADD THIS
    } else {
      this.updateUserLastMessage(contactId);
    }

    // Bring the conversation with the new message to the top
    this.sortUserList();

    // Update the view if the chat is open
    if (this.chatUser && (message.sender === this.chatUser.id || message.receiver === this.chatUser.id)) {
      this.updateDisplayMessages();
      this.scrollToBottom();
    }
  }

  // ADD THIS NEW METHOD TO OPEN THE AI CHAT
  openAiChat() {
    this.users.forEach(item => item.isActive = false);
    this.chatUser = { ...AI_USER, isActive: true };
    this.updateDisplayMessages();
    this.scrollToBottom();
  }

  private sortUserList() {
    this.users.sort((a, b) => {
      const timeA = a.lastMessage?.messageDate?.getTime() || 0;
      const timeB = b.lastMessage?.messageDate?.getTime() || 0;
      return timeB - timeA; // Sort by last message time, descending
    })
    // Refresh the filtered list to reflect the new order
    this.applyUserFilter();
  }

  private updateDisplayMessages() {
    if (!this.chatUser) return;

    this.displayMessages = this.messages
      .filter(x =>
        (x.sender === this.loggedInUser.id && x.receiver === this.safeChatUser.id) ||
        (x.sender === this.safeChatUser.id && x.receiver === this.loggedInUser.id)
      )
      .sort((a, b) => new Date(a.messageDate).getTime() - new Date(b.messageDate).getTime());
  }

  private handleTypingNotification(senderId: string) {
    if (this.chatUser && this.chatUser.id === senderId) {
      this.isTyping = true;

      if (this.typingTimeout) {
        clearTimeout(this.typingTimeout);
      }

      this.typingTimeout = setTimeout(() => {
        this.isTyping = false;
      }, 2000);
    }
  }

  private updateSeenStatus(receiverId: string) {
    this.messages.forEach(msg => {
      if (msg.receiver === receiverId) {
        msg.isSeen = true;
      }
    });
  }

  onSearchChange(text: string) {
    this.searchSubject.next(text);
  }

  private filterUsers(searchText: string): any[] {
    if (!this.users) return [];

    // First filter out the current user
    let filtered = this.users.filter(user => user.id !== this.loggedInUser.id);

    if (this.viewMode === 'contacts') {
      filtered = filtered.filter((user: any) =>
        this.contacts.some(c => c.id === user.id)
      );
    } else if (this.viewMode === 'invite') {
      filtered = filtered.filter((user: any) =>
        !this.contacts.some(c => c.id === user.id)
      );
    }

    if (searchText && searchText.trim() !== '') {
      const lowerText = searchText.toLowerCase();
      filtered = filtered.filter((user: any) =>
        (user.firstName + ' ' + user.lastName).toLowerCase().includes(lowerText) ||
        user.email.toLowerCase().includes(lowerText)
      );
    }

    return filtered;
  }

  private applyUserFilter() {
    this.filteredUserList = this.filterUsers(this.searchText);
  }

  onTyping() {
    if (this.chatUser) {
      this.hubConnection.invoke('SendTypingNotification', this.loggedInUser.id, this.chatUser.id);
    }

  }

  scrollToBottom() {
    setTimeout(() => {
      if (this.chatContainer) {
        this.chatContainer.nativeElement.scrollTop = this.chatContainer.nativeElement.scrollHeight;
      }
    }, 100);
  }

  isImage(fileUrl: string): boolean {
    return /\.(jpeg|jpg|gif|png|webp)$/i.test(fileUrl);
  }

  isFile(fileUrl: string): boolean {
    return !this.isImage(fileUrl);
  }

  downloadAttachment(fileUrl: string) {
    const fileName = fileUrl.split('/').pop();
    if (!fileName) return;

    this.messageService.downloadFile(fileName).subscribe({
      next: (fileBlob) => {
        const downloadLink = document.createElement('a');
        const url = URL.createObjectURL(fileBlob);
        downloadLink.href = url;
        downloadLink.download = fileName; // forces download instead of opening
        downloadLink.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => {
        console.error('Download failed', err);
        alert('Failed to download file.');
      }
    });
  }


  SendDirectMessage() {
    if (!this.chatUser) {
      alert('Please select a user to chat with.');
      return;
    }

    // Check if the current chat is with the AI
    if (this.chatUser.id === 'AI') {
      this.sendAiChatMessage();
      return; // Stop execution here
    }

    if (!this.message?.trim() && !this.selectedFile) return;

    // 1. Generate a unique ID for this client-side message
    const clientMessageId = self.crypto.randomUUID();

    // 2. Create an "optimistic" message object with UNENCRYPTED content
    const optimisticMessage = {
      id: clientMessageId, // Use client ID as temporary DB ID
      clientMessageId: clientMessageId,
      type: 'sent',
      sender: this.loggedInUser.id,
      receiver: this.chatUser.id,
      content: this.message, // <-- Use original, unencrypted message
      messageDate: new Date(),
      isDelivered: false, // Mark as "sending"
      isSeen: false,
      fileUrl: this.selectedFile ? URL.createObjectURL(this.selectedFile) : null,
      isVoiceMessage: this.selectedFile?.name === 'voice-message.ogg',
    };

    // 3. Add the optimistic message to the UI immediately
    this.messages.push(optimisticMessage);
    this.updateDisplayMessages();
    this.scrollToBottom();

    // 4. Clear the input fields
    const messageToSend = this.message;
    const fileToSend = this.selectedFile;
    this.message = '';
    this.selectedFile = null;
    this.filePreviewUrl = null;

    const senderPublicKey = JSON.parse(localStorage.getItem('login-user') || '{}').publicKey;
    if (!senderPublicKey) {
      alert("Could not find your own public key. Cannot send message.");
      return;
    }

    // 5. Perform the encryption and send to the server
    this.messageService.getPublicKey(this.chatUser.id).subscribe({
      next: (res) => {
        const recipientPublicKey = res.publicKey;
        if (!recipientPublicKey) {
          alert("Could not retrieve recipient's key. Cannot send message.");
          // Optional: remove or mark the optimistic message as failed
          return;
        }

        const symmetricKey = this.encryptionService.generateSymmetricKey();
        // 1. Encrypt for the RECIPIENT
        const receiverEncryptedKey = this.encryptionService.encryptSymmetricKey(symmetricKey, recipientPublicKey);

        // 2. Encrypt for the SENDER (yourself)
        const senderEncryptedKey = this.encryptionService.encryptSymmetricKey(symmetricKey, senderPublicKey);

        if (!receiverEncryptedKey || !senderEncryptedKey) {
          alert('Failed to encrypt session key. Cannot send message.');
          return;
        }

        const encryptedMessage = this.encryptionService.encryptMessage(messageToSend, symmetricKey);

        const formData = new FormData();
        if (fileToSend) {
          formData.append('File', fileToSend);
        }

        formData.append('SenderId', this.loggedInUser.id);
        formData.append('ReceiverId', this.safeChatUser.id);
        formData.append('Message', encryptedMessage);
        formData.append('EncryptedKey', receiverEncryptedKey as string);
        formData.append('SenderEncryptedKey', senderEncryptedKey as string);
        formData.append('ClientMessageId', clientMessageId); // <-- Send the client ID
        formData.append('IsVoiceMessage', (optimisticMessage.isVoiceMessage).toString());

        // We no longer need to do anything in the subscribe block here,
        // as the confirmation will be handled by the SignalR `handleNewMessage` listener.
        this.messageService.uploadMessageWithFile(formData).subscribe({
          error: (err) => {
            console.error('Message send failed', err);
            // Here you can find the optimistic message and mark it as 'failed'
            const failedMsg = this.messages.find(m => m.clientMessageId === clientMessageId);
            if (failedMsg) failedMsg.isDelivered = 'failed';
          },
        });
      },
      error: (err) => {
        console.error("Failed to get recipient's public key", err);
      }
    });
  }

  private sendAiChatMessage() {
    if (!this.message?.trim()) return;

    const messageToSend = this.message;
    this.message = ''; // Clear input immediately

    // Optimistically add user's message to the UI
    const optimisticMessage = {
      id: self.crypto.randomUUID(),
      type: 'sent',
      sender: this.loggedInUser.id,
      receiver: 'AI',
      content: messageToSend,
      messageDate: new Date(),
      isDelivered: true,
      isSeen: true // AI messages are "seen" instantly
    };
    this.messages.push(optimisticMessage);
    this.updateDisplayMessages();
    this.updateAiLastMessage();
    this.scrollToBottom();

    this.isAiTyping = true;
    this.scrollToBottom();

    // Send to the backend. The backend will send both the user's message
    // and the AI's response back through SignalR, which `handleNewMessage` will process.
    this.messageService.sendAiMessage({ message: messageToSend }).subscribe({
      error: err => {
        console.error('Failed to send message to AI', err);

        this.isAiTyping = false; 
        // Optionally handle the error in the UI
        const errorMessage = {
            id: self.crypto.randomUUID(),
            type: 'received',
            sender: 'AI',
            receiver: this.loggedInUser.id,
            content: "Sorry, I couldn't process that. Please try again.",
            messageDate: new Date(),
        };
        this.messages.push(errorMessage);
        this.updateDisplayMessages();
        this.updateAiLastMessage();
        this.scrollToBottom();
      }
    });
  }

  openChat(user: any) {
    if (!user.isContact && !user.isOnline) {
      alert('Please send an invite to this user first');
      this.showInviteDialog = true;
      this.inviteEmail = user.email;
      return;
    }

    // ADD A CHECK TO ENSURE AI IS NOT TREATED AS A REGULAR USER HERE
    if (user.id === 'AI') {
      this.openAiChat();
      return;
    }

    this.users.forEach((item: any) => {
      item['isActive'] = false;
    });
    user['isActive'] = true;
    this.chatUser = user;
    this.displayMessages = this.messages.filter(x =>
      (x.sender === this.loggedInUser.id && x.receiver === this.safeChatUser.id) ||
      (x.sender === this.safeChatUser.id && x.receiver === this.loggedInUser.id)
    );

    // Mark messages as seen
    this.hubConnection.invoke('MarkMessagesAsSeen', this.safeChatUser.id, this.loggedInUser.id)
      .catch(err => console.error('Error marking messages as seen', err));
  }

  private makeItOnline() {
    if (!this.users || !this.connectedUsers) {
      console.warn('Missing data for online status', {
        users: this.users,
        connectedUsers: this.connectedUsers
      });
      return;
    }

    // Reset all to offline first
    this.users.forEach(user => user.isOnline = false);

    // Mark connected users with case-insensitive comparison
    this.connectedUsers.forEach(connectedUser => {
      const user = this.users.find(u =>
        u.id.toLowerCase() === connectedUser.UserId?.toLowerCase()
      );

      if (user) {
        user.isOnline = true;
      }
    });

    this.filteredUserList = [...this.filteredUserList];
  }

  deleteMessage(message: any, deleteType: any, isSender: any) {
    let deleteMessage = {
      'deleteType': deleteType,
      'message': message,
      'deletedUserId': this.loggedInUser.id
    }
    this.hubConnection.invoke('DeleteMessage', deleteMessage)
      .then(() => console.log('publish delete request'))
      .catch(err => console.error(err));
    message.isSenderDeleted = isSender;
    message.isReceiverDeleted = !isSender;
  }

  onLogout() {
    this.hubConnection.invoke("RemoveOnlineUser", this.loggedInUser.id)
      .then(() => {
        this.messages.push('User Disconnected Successfully')
      })
      .catch(err => {
        console.error('Error removing user from online list:', err);
      })
      .finally(() => {
        // Clear all user-related data from local storage
        localStorage.removeItem('token');
        localStorage.removeItem('user'); // if you're storing user info

        // Optionally clear entire localStorage if needed
        // localStorage.clear();

        // ALSO CLEAR PRIVATE KEY
        localStorage.removeItem('privateKey');
        // Navigate to login page
        this.router.navigate(['/user/login']);
      });
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;

    if (this.fileWarningTimeout) {
      clearTimeout(this.fileWarningTimeout);
    }

    if (input.files?.length) {
      this.selectedFile = input.files[0];
      this.fileTooLarge = this.selectedFile.size > this.maxFileSizeMB * 1024 * 1024;

      if (this.fileTooLarge) {
        this.selectedFile = null;
        this.filePreviewUrl = null;
        input.value = '';
        this.fileWarningTimeout = setTimeout(() => {
          this.fileTooLarge = false;
        }, 3000);
        return;
      }

      // ✅ Generate preview if image
      if (this.isImage(this.selectedFile.name)) {
        this.filePreviewUrl = URL.createObjectURL(this.selectedFile);
      } else {
        this.filePreviewUrl = null;
      }
    } else {
      this.selectedFile = null;
      this.filePreviewUrl = null;
      this.fileTooLarge = false;
    }
  }


  clearSelectedFile() {
    this.selectedFile = null;
    this.filePreviewUrl = null;
    const fileInput = document.getElementById('attachmentInput') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  }

  async toggleVoiceRecording() {
    if (this.isRecording) {
      this.stopRecording();
    } else {
      await this.startRecording();
    }
  }

  async startRecording() {
    try {
      this.isRecording = true;
      this.recordingTime = 0;
      this.audioChunks = [];

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaRecorder = new MediaRecorder(stream);

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.audioChunks.push(event.data);
        }
      };

      this.mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(this.audioChunks, { type: 'audio/ogg; codecs=opus' });
        this.selectedFile = new File([audioBlob], 'voice-message.ogg', { type: 'audio/ogg' });
        this.isRecording = false;

        // Stop all tracks
        stream.getTracks().forEach(track => track.stop());

        // Auto-send after recording stops
        // if (this.selectedFile) {
        //   this.SendDirectMessage(true);
        // }
      };

      // Start recording
      this.mediaRecorder.start(100); // Collect data every 100ms

      // Start timer
      this.recordingInterval = setInterval(() => {
        this.recordingTime++;
        if (this.recordingTime >= this.maxRecordingTime) {
          this.stopRecording();
        }
      }, 1000);

    } catch (error) {
      console.error('Error starting recording:', error);
      this.isRecording = false;
      alert('Could not access microphone. Please check permissions.');
    }
  }

  stopRecording() {
    if (this.mediaRecorder && this.isRecording) {
      this.mediaRecorder.stop();
      clearInterval(this.recordingInterval);
    }
  }

  playAudio(file: File | string | null) {
    if (!file) {
      console.error('No file provided to play');
      return;
    }

    if (this.audioElement) {
      this.audioElement.pause();
    }

    const url = typeof file === 'string' ? file : URL.createObjectURL(file);
    this.audioElement = new Audio(url);
    this.audioElement.play().catch(e => console.error('Error playing audio:', e));
  }

  closeChat() {
    // 1. Clear the currently selected chat user.
    this.chatUser = null;

    // 2. Un-highlight the active user in the sidebar for a clean UI.
    this.users.forEach(user => user.isActive = false);
  }
}
