import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { environment } from "./../../environments/environment";
import { Observable } from "rxjs";

@Injectable({
  providedIn: 'root'
})
export class MessageService {
  readonly BaseURI = environment.apiBaseUrl;
  constructor(private http: HttpClient) {

  }
  getUserMessages(userId: string): Observable<any> {
    return this.http.get(this.BaseURI + `/message/user-messages/${userId}`);
  }
  deleteMessage(message: any) {
    return this.http.post(this.BaseURI + '/message', message);
  }

  uploadMessageWithFile(formData: FormData): Observable<any> {
    const token = localStorage.getItem("token");
    return this.http.post(`${this.BaseURI}/message/send`, formData, {
      headers: {
        'Authorization': `Bearer ${token || ''}`
      }
    });
  }

  downloadFile(fileName: string) {
    const token = localStorage.getItem('token');

    return this.http.get(`${this.BaseURI}/message/download/${fileName}`, {
      headers: {
        'Authorization': `Bearer ${token || ''}`
      },
      responseType: 'blob'  // <-- Important for file download
    });
  }

  markAsSeen(data: { senderId: string, receiverId: string }) {
    return this.http.post(`${this.BaseURI}/message/seen`, data);
  }

  sendInvite(invite: { senderId: string, receiverEmail: string }) {
    return this.http.post(`${this.BaseURI}/account/SendInvite`, invite);
  }

  respondToInvite(response: { inviteId: string, isAccepted: boolean }) {
    return this.http.post(`${this.BaseURI}/account/RespondToInvite`, response);
  }

  getContacts(userId: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.BaseURI}/account/contacts/${userId}`);
  }

  getPublicKey(userId: string): Observable<{ publicKey: string }> {
    return this.http.get<{ publicKey: string }>(`${this.BaseURI}/account/user/${userId}/publicKey`);
  }

  blockUser(blockedId: string): Observable<any> {
    return this.http.post(`${this.BaseURI}/account/block`, { blockedId });
  }

  unblockUser(blockedId: string): Observable<any> {
    return this.http.post(`${this.BaseURI}/account/unblock`, { blockedId });
  }

  getBlockedUsers(): Observable<any[]> {
    return this.http.get<any[]>(`${this.BaseURI}/account/blocked-users`);
  }

  sendAiMessage(message: { message: string }): Observable<any> {
    return this.http.post(`${this.BaseURI}/aichat/send`, message);
  }
}