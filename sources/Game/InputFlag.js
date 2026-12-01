import countriesData from '../data/countries.js'
import { Events } from './Events.js'

const AVAILABLE_FLAG_CODES = new Set([
    'ad', 'ae', 'af', 'ag', 'ai', 'al', 'am', 'ao', 'aq', 'ar', 'as', 'at', 'au', 'aw', 'ax', 'az',
    'ba', 'bb', 'bd', 'be', 'bf', 'bg', 'bh', 'bi', 'bj', 'bl', 'bm', 'bn', 'bo', 'bq', 'br', 'bs', 'bt', 'bv', 'bw', 'by', 'bz',
    'ca', 'cc', 'cd', 'cf', 'cg', 'ch', 'ci', 'ck', 'cl', 'cm', 'cn', 'co', 'cr', 'cu', 'cv', 'cw', 'cx', 'cy', 'cz',
    'de', 'dj', 'dk', 'dm', 'do', 'dz', 'ec', 'ee', 'eg', 'eh', 'er', 'es', 'et', 'fi', 'fj', 'fk', 'fm', 'fo', 'fr',
    'ga', 'gb', 'gd', 'ge', 'gf', 'gg', 'gh', 'gi', 'gl', 'gm', 'gn', 'gp', 'gq', 'gr', 'gs', 'gt', 'gu', 'gw', 'gy',
    'hk', 'hm', 'hn', 'hr', 'ht', 'hu', 'hy', 'id', 'ie', 'il', 'im', 'in', 'io', 'iq', 'ir', 'is', 'it',
    'je', 'jj', 'jm', 'jo', 'jp', 'ke', 'kg', 'kh', 'ki', 'kj', 'km', 'kn', 'kp', 'kr', 'kw', 'ky', 'kz',
    'la', 'lb', 'lc', 'lf', 'li', 'lk', 'lr', 'ls', 'lt', 'lu', 'lv', 'ly', 'ma', 'mc', 'md', 'me', 'mf', 'mg'
])

function makeFlagFallbackSvg(code)
{
    const label = String(code || 'UN').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 2) || 'UN'
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="22" viewBox="0 0 32 22"><rect width="32" height="22" rx="4" fill="#1e2433"/><rect x="0.75" y="0.75" width="30.5" height="20.5" rx="3.25" fill="none" stroke="#64748b" stroke-width="1"/><text x="16" y="14.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" font-weight="700" fill="#e2e8f0">${label}</text></svg>`
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export class InputFlag
{
    constructor(element)
    {
        // Setup
        this.element = element
        this.buttonElement = this.element.querySelector('.js-flag-button')
        this.currentElement = this.buttonElement.querySelector('.js-flag')
        this.selectElement = this.element.querySelector('.js-flag-select')
        this.closeElement = this.element.querySelector('.js-flag-close')
        this.searchElement = this.element.querySelector('.js-flag-search')
        this.removeElement = this.element.querySelector('.js-flag-remove')
        this.noResultElement = this.element.querySelector('.js-no-result')
        this.scrollerElement = this.element.querySelector('.js-scroller')

        this.events = new Events()
        this.inDOM = false
        this.isOpen = false
        this.countries = new Map()
        this.country = null

        this.setCountries()
        this.setSearch()

        // DOM events
        this.removeElement.addEventListener('click', (event) =>
        {
            event.preventDefault()
            this.select(null)
        })

        this.buttonElement.addEventListener('click', (event) =>
        {
            event.preventDefault()
            this.open()
        })

        this.closeElement.addEventListener('click', (event) =>
        {
            event.preventDefault()
            this.close()
        })

        // Country code
        let countryCode = ''

        const localCountryCode = localStorage.getItem('countryCode')
        if(localCountryCode)
            countryCode = localCountryCode

        if(countryCode === '')
        {
            const locale = Intl.DateTimeFormat().resolvedOptions().locale
            
            if(locale)
            {
                const localeSplit = locale.split('-')

                if(localeSplit.length)
                {
                    countryCode = localeSplit[localeSplit.length - 1].toLowerCase()
                }
            }
        }

        if(countryCode !== '')
        {
            this.country = this.countries.get(countryCode) ?? null

            if(this.country)
            {
                this.currentElement.src = this.country.imageUrl
                this.buttonElement.classList.add('has-flag')
            }
        }
    }

    setCountries()
    {
        for(const _country of countriesData)
        {
            const code = _country[2]
            const imageUrl = AVAILABLE_FLAG_CODES.has(code)
                ? `/ui/flags/${code}.webp`
                : makeFlagFallbackSvg(code)
            const element = document.createElement('div')
            element.classList.add('choice')
            element.innerHTML = /* html */`
                <img class="js-flag flag" src="${imageUrl}" loading="lazy">
                <span class="label">${_country[0]} (${code})</span>
            `

            const country = {}
            country.element = element
            country.terms = `${_country[0]} ${_country[1]} ${code}`
            country.imageUrl = imageUrl
            country.code = code

            country.element.addEventListener('click', () =>
            {
                this.select(country)
            })

            this.countries.set(country.code, country)
        }
    }

    setSearch()
    {
        const searchFlag = (value) =>
        {
            const sanatizedValue = value.trim()
            let found = false

            // Empty search => All countries
            if(sanatizedValue === '')
            {
                found = true
                this.countries.forEach((country) =>
                {
                    country.element.style.display = 'block'
                })
            }

            // Non-empty search => Search each terms
            else
            {
                this.countries.forEach((country) =>
                {
                    if(country.terms.match(new RegExp(sanatizedValue, 'i')))
                    {
                        found = true
                        country.element.style.display = 'block'
                    }
                    else
                    {
                        country.element.style.display = 'none'
                    }
                })
            }

            // No result
            if(!found)
                this.noResultElement.classList.add('is-visible')
            else
                this.noResultElement.classList.remove('is-visible')
        }

        this.searchElement.addEventListener('input', () =>
        {
            searchFlag(this.searchElement.value)
        })
    }

    addToDOM()
    {
        this.countries.forEach(_country =>
        {
            this.scrollerElement.appendChild(_country.element)
        })
        
        this.inDOM = true
    }

    open()
    {
        // Already
        if(this.isOpen)
            return

        // Not yet in DOM > Add
        if(!this.inDOM)
            this.addToDOM()

        this.isOpen = true
        this.selectElement.classList.add('is-visible')
        this.searchElement.focus()

        if(this.country)
            this.scrollerElement.scrollTop = this.country.element.offsetTop - 15
    }

    close()
    {
        // Already
        if(!this.isOpen)
            return

        this.isOpen = false
        this.selectElement.classList.remove('is-visible')
    }

    select(country = null)
    {
        // Selected a flag
        if(country)
        {
            this.country = country
            this.currentElement.src = country.imageUrl
            this.buttonElement.classList.add('has-flag')
            localStorage.setItem('countryCode', country.code)
        }

        // Selected no flag
        else
        {
            this.country = null
            this.buttonElement.classList.remove('has-flag')
            localStorage.removeItem('countryCode')
        }

        // Trigger event
        this.events.trigger('change', [ country ])

        this.close()
    }
}