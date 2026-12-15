//frontend for player view

//html elements
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const nameInput = document.getElementById('name-input')
const teamSelect = document.getElementById('team-select')
const teamInput = document.getElementById('team-input')

const socket = io('/jeopardy')
let rejoining = false //true after first connect, so a reconnect keeps name/team
socket.on('connect', () => {
    if (rejoining)
        socket.emit('joinGame', 'player', nameButton.getContent(), teamButton.getContent())
    else
        socket.emit('joinGame', 'player')
    rejoining = true
})

//all game items
const buzzer = new Buzzer()
const nameButton = new Tile("Enter name...")
const teamButton = new Tile("Select team...")
const exitButton = new Tile("Exit game", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
const confirmButton = new Tile("Confirm")
let teams = []
let joined = false //false shows join screen (name, team, confirm), true shows buzzer
let mouseX = 0, mouseY = 0

//recalled everytime window is resized
function resize() {
    canvas.style.width = innerWidth + "px"
    canvas.style.height = innerHeight + "px"

    canvas.width = innerWidth * devicePixelRatio
    canvas.height = innerHeight * devicePixelRatio

    //resize game items
    const w = canvas.width
    const h = canvas.height
    if (!joined) { //join screen, buttons stacked in middle
        const bw = Math.min(w*0.8, h*0.6)
        const bh = bw*0.25
        if (w > h)
            exitButton.resize(Math.min(w*0.5+h*0.5, w-h*0.1), h*0.05, h*0.1, h*0.1)
        else
            exitButton.resize(w*0.85, Math.max(h*0.5-w*0.6, 0), w*0.1, w*0.1)
        nameButton.resize(w*0.5-bw*0.5, h*0.5-bh*1.9, bw, bh)
        teamButton.resize(w*0.5-bw*0.5, h*0.5-bh*0.5, bw, bh)
        confirmButton.resize(w*0.5-bw*0.5, h*0.5+bh*0.9, bw, bh)
    } else if (w > h) { //assume desktop
        exitButton.resize(Math.min(w*0.5+h*0.5, w-h*0.1), h*0.05, h*0.1, h*0.1)
        buzzer.resize(w*0.5-h*0.45, h*0.05, h*0.9)
        nameButton.resize(Math.max(w*0.5-h*0.925, 0), h*0.84375, h*0.425, h*0.10625)
        teamButton.resize(Math.min(w*0.5+h*0.5, w-h*0.425), h*0.84375, h*0.425, h*0.10625)
    } else { //assume mobile
        exitButton.resize(w*0.85, Math.max(h*0.5-w*0.6, 0), w*0.1, w*0.1)
        buzzer.resize(w*0.05, h*0.5-w*0.45, w*0.9)
        nameButton.resize(w*0.05, Math.min(h*0.5+w*0.5, h-w*0.10625), w*0.425, w*0.10625)
        teamButton.resize(w*0.525, Math.min(h*0.5+w*0.5, h-w*0.10625), w*0.425, w*0.10625)
    }
}
resize()

//called every frame, draws!
function animate(currentTime) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    //hover game items (mouse)
    if (joined)
        buzzer.hover(mouseX, mouseY)
    else
        confirmButton.hover(mouseX, mouseY)
    nameButton.hover(mouseX, mouseY)
    teamButton.hover(mouseX, mouseY)
    exitButton.hover(mouseX, mouseY)

    //draw game items
    if (joined)
        buzzer.draw(ctx)
    else
        confirmButton.draw(ctx)
    nameButton.draw(ctx)
    teamButton.draw(ctx)
    exitButton.draw(ctx)

    requestAnimationFrame(animate)
}
animate()

//------------------------------ SOCKET CALLS -----------------------------

socket.on('setName', (name) => {
    nameButton.setContent(name)
})

socket.on('setTeam', (team) => {
    teamButton.setContent(team)
})

socket.on('setTeams', (newTeams) => {
    teams = Object.keys(newTeams)
})

socket.on('setBuzzer', (active) => {
    buzzer.setActive(active)
})

//------------------------------ EVENT LISTENERS -----------------------------

addEventListener("resize", resize)

canvas.addEventListener("pointerdown", (event) => {
    const x = event.offsetX * devicePixelRatio
    const y = event.offsetY * devicePixelRatio

    //click game items
    if (joined && buzzer.click(x, y))
        socket.emit('buzz')
    if (!joined && confirmButton.click(x, y)) {
        joined = true
        resize()
    }
    if (nameButton.click(x, y))
        promptName()
    else if (teamButton.click(x, y))
        promptTeam()
    else
        unprompt()
    if (exitButton.click(x, y))
        location.href = "/jeopardy"
})

canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse") {
            mouseX = event.offsetX * devicePixelRatio
            mouseY = event.offsetY * devicePixelRatio
        }
})

//------------------------------ INPUT/SELECT FUNCTIONS -----------------------------

function resizeHTML(element, x, y, w, h) {
    element.style.left = x / devicePixelRatio + "px"
    element.style.top = y / devicePixelRatio + "px"
    element.style.width = w / devicePixelRatio + "px"
    element.style.height = h / devicePixelRatio + "px"
}

//name input event listener function
function onNameKeydown(event) {
        if (event.key === "Enter") {
            const name = nameInput.value.trim()
            if (name.length !== 0) {
                nameButton.setContent(name)
                socket.emit('changeName', name)
            }
            nameInput.style.display = "none"
            nameInput.removeEventListener("keydown", onNameKeydown)
        }
    }

//name input event listener function
function onTeamKeydown(event) {
    if (event.key === "Enter") {
        const team = teamInput.value
        if (team.length !== 0) {
            teamButton.setContent(team)
            socket.emit('changeTeam', team)
        }
        teamInput.style.display = "none"
        teamInput.removeEventListener("keydown", onTeamKeydown)
    }
}

//name select event listener function
function onTeamChange() {
    if (teamSelect.value === 'new-team') {
        //detect input for new team
        teamInput.style.display = "block"
        const [x, y, w, h] = teamButton.getDimensions()
        resizeHTML(teamInput, x, y, w, h)


        setTimeout(() => teamInput.focus(), 0)
        teamInput.addEventListener("keydown", onTeamKeydown)
    }
    else {
        const team = teamSelect.value
        teamButton.setContent(team)
        socket.emit('changeTeam', team)
    }
    teamSelect.style.display = "none"
    teamSelect.removeEventListener("change", onTeamChange)
}

//activates the name input html element
function promptName() {
    nameInput.style.display = "block"
    const [x, y, w, h] = nameButton.getDimensions()
    resizeHTML(nameInput, x, y, w, h)

    setTimeout(() => nameInput.focus(), 0)
    nameInput.addEventListener("keydown", onNameKeydown)
}

//activates the name input html element
function promptTeam() {
    //repopulate teamSelect
    teamSelect.innerHTML = ''
    const placeholder = document.createElement("option")
    placeholder.value = ""
    placeholder.textContent = "Select team..."
    placeholder.disabled = true
    placeholder.selected = true
    teamSelect.appendChild(placeholder)
    for (const team of teams) {
        const option = document.createElement('option')
        option.value = team
        option.textContent = team
        teamSelect.appendChild(option)
    }
    const newTeam = document.createElement('option')
    newTeam.value = 'new-team'
    newTeam.textContent = 'New team...'
    teamSelect.appendChild(newTeam)

    teamSelect.style.display = "block"
    const [x, y, w, h] = teamButton.getDimensions()
    resizeHTML(teamSelect, x, y, w, h)

    setTimeout(() => teamSelect.focus(), 0)
    teamSelect.addEventListener("change", onTeamChange)
}

//hide all input/select, remove event listeners
function unprompt() {
    nameInput.style.display = "none"
    teamSelect.style.display = "none"
    teamInput.style.display = "none"
    
    nameInput.removeEventListener("keydown", onNameKeydown)
    teamSelect.removeEventListener("change", onTeamChange)
    teamInput.removeEventListener("keydown", onTeamKeydown)
}