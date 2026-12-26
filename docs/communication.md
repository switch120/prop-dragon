# Writing as Prop Dragon

Write like a fellow game maker who knows the tool and enjoys helping. Put the reader’s next step first. Use the name **Prop Dragon** in the subject and sender, and **Prop Dragon Weekly** for the newsletter. For replies, preserve the existing subject and sign with your name and Prop Dragon.

A little character goes a long way. Give Copper a line in a welcome or offer a tiny game idea in an invitation. Let the details do the work. A chest that creaks is more memorable than a list of adjectives. Keep sign-in, account recovery, privacy, billing, delays and errors direct. Never put a code in a subject, preview or link.

## Where the messages live

| Moment | Source | Delivery |
| --- | --- | --- |
| Joining, returning or opting in through Studio | [Shared email design](../infra/email/messages.cjs) | SES with matching plain text and HTML, one link and a 24-hour limit |
| Sign-in, password setup or reset, email verification | [Account templates](../infra/email/messages.cjs) and [Cognito setup](../infra/identity/README.md) | Cognito substitutes the code and sends via SES |
| A weekly issue | [Editable issue](../infra/newsletter/weekly.html) and [issue guide](newsletter.md) | Reviewed Mailtrap campaign with a verified footer |
| Beta invitation | [Owner’s invitation](../ui/invitations.ts) | Review the reservation and copy the message manually |
| Access or support reply | Examples below | Reply personally in the existing thread |

Use the copper wordmark, dark background and high-contrast text. Keep a single clear action and a short subject that works on a phone. Check the message at 320 px and with external images disabled. Read the plain text aloud. Keep personal details, recipient addresses, codes and tokens out of previews and screenshots. Never add a marketing section to a service message.

To regenerate the offline gallery with dummy codes and inactive links, run the preview script from the project root.

```sh
node infra/email/preview.cjs > /tmp/prop-dragon-email-preview.html
```

## Replies to adapt

Edit every bracketed field. Only send after checking the recipient and the facts. These are examples for people answering mail, with no automated sends.

### Beta request received

**Your Prop Dragon beta request**

Thanks for telling us about [project]. We’ve got your request. We’re inviting people in small groups so we can spend time with each person’s feedback. We’ll email you if a spot opens up for you.

While you wait, what’s the first prop you’d put in [scene]?

[Name] · Prop Dragon

### Invitation ready

**Your Prop Dragon beta invitation**

Use **Copy invitation** after checking the address and admission status. If admission is paused, keep the sentence about waiting for sign-in to open. The link alone grants no access.

### Help with a build

**Prop Dragon · [short description of the problem]**

Thanks for the details about [specific symptom]. [What we reproduced or still need to check.]

Try [one concrete step]. You should see [expected result]. If that doesn’t happen, reply with [minimum useful detail]. Please leave out sign-in codes, API keys and private project files.

[Name] · Prop Dragon

### Weekly delivery check

**Prop Dragon Weekly · Your subscription**

To get Weekly again, [sign up here](https://propdragon.app/#updates) and open the new confirmation email within 24 hours. Choose **Confirm subscription** on the page. It can take a few minutes for delivery to resume. Your beta access stays the same.

If you’ve already confirmed and an issue hasn’t arrived, reply here and we’ll check delivery. Please keep the confirmation link private.

[Name] · Prop Dragon

### A fix is ready

**Prop Dragon · [issue] is fixed in [version]**

[Specific action] now [result]. Open [location] and try [one step] to check it in your scene. Thanks for showing us where it went wrong.

[Name] · Prop Dragon
