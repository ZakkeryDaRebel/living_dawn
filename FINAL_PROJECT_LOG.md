# Final Project Log

| Date  | What                                                                                                                 | Hours |
| ----- | -------------------------------------------------------------------------------------------------------------------- | ----- |
| 10/12 | Setting Codex up and researching past assignments on ideas on ways I can set up the website for this project         | 0.5   |
| 11/11 | Writing down some notes for the EDR and System Design Services                                                       | 0.5   |
| 11/13 | Met with Dr Reynolds to discuss database tables and what software systems are being used                             | 0.5   |
| 11/18 | In class Project Pitch, cloning git repo, filling out this log, and submitting Initial Design assignment             | 1     |
| 11/22 | Deciding between Supabase and Firebase, creating a plan                                                              | 0.5   |
| 11/23 | Before class setting up of the project and chatting with AI, in class discussions and planning                       | 1     |
| 12/1  | Set up Supabase, Verel, Resend, and getting the website set up with example information and format                   | 2.5   |
| 12/2  | Set up supabase sql tables, Google OAuth, Resend email, Supabase RLS for customers, coaches, & admins, & tests       | 5.5   |
| 12/4  | Set up development project with fake data, added delete account and cancel bookings, and more tests                  | 2.5   |
| 12/5  | Update color scheme, add logo, front end changes with calandar, offers, and photo carosuel with tests                | 4     |
| 12/7  | Learn diff between migrations and edge functions, fix and add tests, admin dashboard, blog posting and embedding     | 4     |
| 12/8  | Code cleanup, adjust content to correct buisness concepts, add tests, front page photo, RAG system, prepare for demo | 3.5   |
| 12/9  | Improve performance, speed, security, make diagrams and finish Final Project Report, then demo in class and post     | 2     |

## Total: 28 hr 0 min / 30 hr

# Final Project Report

## Project Summary

For this project, I created a website that has the front end deployed on Vercel and the backend deployed on Supabase. This was a website I made for my wife so that she can better promote her new buisness and also attract clients more.

## Diagrams

The diagrams are found [here](./docs//website-diagrams.md)

## Demo Video

The demo video is [here](./docs//2026-12-09%2017-52-00.mp4)

## What did I learn?

1. I learned more about how to use Vercel and Supabase in both a production and development stage. I would push any changes on my code onto a development branch which would then go to Vercel's preview section, and it would grab a 2nd Supabase project that is set up for development (and has fake information on it). If I felt confident about the code, then I can go merge it into main, which Vercel would then push to production and would reference the 1st Supabase project that is set up for production (and has actual information or will have actual information on it).

1. AI is talented and smart, and honestly really good at writing code. But somethign that the AI didn't do so well at was creating structure. I often took some of the learning concepts from CS 340 and kept reminding Codex about them to ensure that it was following good coding principles.

1. I had talked to ChatGPT to create an over arching plan, and that was really helpful as it gave me big goals and small steps to accomplish those goals. Then I took the plan step by step and gave it to my AI agent to code it up, which was then able to code it up decently quickly. After everything was coded up, I ensured it was tested, following good coding principles, and then I was able to feel confident in the code. This was just a really good workflow that Dr Wilkerson has discussed when using AI, and it was good to put that to the test and see just how effective that was and how easy it was to get Codex to code things up when broken into smaller chunks.

## Does your project integrate with AI? If yes, describe

Yes, we have a RAG system that takes information from the blogs and podcasts stored in the database and their embedding. In addition, we have an embedding for the content that is found on the front pages. These embeddings are created with OpenAI's text-embedding-3-small. In addition, the RAG directly talks to OpenAI's chat API to grab information from the website and turn it into a user friendly response.

## How did you use AI to build your project?

As I stated in my learning, I had ChatGPT create an overarching plan that had about 12 main parts to it. But each part was broken up into smaller steps. I then took these parts and steps and gave them one bit at a time to Codex to code up. Then I also had Codex write tests, improve parts of the code, and honestly do most of the heavy lifting.

## Why this project is interesting to you

This project was very interesting to me because it was for my wife! At the beginning of the semester, she was having some of the foundation for her buisness all set up, and I wanted to help her out, and I thought creating a website would be very helpful for her! I knew that I wasn't certain how much time I would have to work on it, so incorporating it into my final project for this class was a great way to add it to my schedule without taking time away from school and work.

This was also one of the first projects I've used AI a lot to work on it, so it was really interesting getting into the AI agentic workflow and get a project done in such a short amount of time! I originally was planning on doing a lot more myself, but just about all of the code was written by Codex, which was really impressive how much it was able to do in such a short amount of time, because if it was just me, I wouldn't be anywhere near this amount.

## Explanation of the following

### Failover strategy

At the moment, there is no failover strategy. So this is definetely something that I should look into adding. Looking into it more, turns out that there is an automatic backup if you are paying for it.

### Scaling

The front end uses React, which is status and doesn't need scaling. The backend database operations and edge functions are hosted by Supabase, which allows for scaling to as many users as there wants to be. Though for some of the better scalability options, I will need to purchase a pro plan and pay money.

### Performance

My performance is pretty good. The code is able to run concurrently, and the schema has indexes for common information and lookups to safe time, in addition to a HNSW vector for content search. Probably could be improved more to be honest though.

### Authentication

Authentication is handled by Supabase Auth, and there is email/password, verification and recovery, Google OAuth, and magic links. Client persists information and the Supabase stores the session. There is RLS through Supabase as well to ensure not only Authenticaiton, but Authorization when accessing sensitive information.

### Concurrency (if applicable)

Booking a session is where concurrency becomes the most important, and that should be protected in the database. A trigger locks the session row before counting reserved seats, then rejects reservations that exceed capacity. A unique index also prevents a customer from having multiple active bookings for the same session.

## Link to post in class channel

My [post](<https://teams.microsoft.com/l/message/19:300a7be927c641e594f055f5a835fbe8@thread.tacv2/1796864347049?tenantId=c6fc6e9b-51fb-48a8-b779-9ee564b40413&groupId=b86c5bcb-e75f-451a-ae35-ed8e1c660524&parentMessageId=1796864347049&teamName=CS%20452%20(Fall%202026)%20002&channelName=Report%20-%20Final%20Project&createdTime=1796864347049>) in the class channel
